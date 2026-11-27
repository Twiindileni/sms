// Purpose Technology SMS API — HTTP app (data layer + SMS provider are injected)
import express from 'express';
import {
  normalizeNumber, segmentCount, TRIAL_TEMPLATES, generateApiKey, hashKey,
  PENDING, publicMessage, rateLimiter, lastNDays, summarize,
} from './util.js';
import { isSafeWebhookUrl } from './webhooks.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_KEYS = 10;

export function createApp({ db, sms, webhooks, config }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use('/twilio', express.urlencoded({ extended: false }));

  const apiLimit = rateLimiter({ perMinute: config.apiRateLimit ?? 60 });
  const portalSendLimit = rateLimiter({ perMinute: 20 });
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // ================= core: send one SMS for a customer =================
  async function sendForUser({ profile, to, body, source, apiKeyId = null, callbackUrl = null }) {
    const number = normalizeNumber(to, config.defaultCountryCode);
    if (!number) return { ok: false, http: 400, code: 'invalid_number', message: `"${to}" is not a valid phone number` };

    const trial = await sms.isTrial();
    if (trial && !TRIAL_TEMPLATES.includes(body)) {
      return {
        ok: false, http: 400, code: 'trial_template_required',
        message: `This gateway is in Twilio trial mode. "body" must be one of: ${TRIAL_TEMPLATES.join(', ')}`,
      };
    }
    const segments = trial ? 1 : segmentCount(body);
    const credits = segments * (config.creditsPerSegment ?? 1);

    if (profile.status !== 'active') return { ok: false, http: 403, code: 'account_suspended', message: 'This account is suspended' };
    const balance = await db.spendCredits(profile.id, credits, `SMS to ${number}`);
    if (balance < 0) {
      return { ok: false, http: 402, code: 'insufficient_credits', message: `Not enough credits (needs ${credits}). Contact Purpose Technology to top up.` };
    }

    let msg;
    try {
      msg = await db.insertMessage({
        user_id: profile.id, api_key_id: apiKeyId, source, to_number: number, body,
        segments, credits_charged: credits, status: 'queued', callback_url: callbackUrl,
      });
    } catch (e) {
      await db.addCredits(profile.id, credits, 'Refund: could not record message');
      throw e;
    }

    try {
      const sent = await sms.send({
        to: number, body,
        statusCallback: config.publicBaseUrl ? `${config.publicBaseUrl}/twilio/status` : undefined,
      });
      msg = await db.updateMessage(msg.id, { twilio_sid: sent.sid, status: sent.status || 'queued' });
      return { ok: true, message: msg, balance };
    } catch (err) {
      const refunded = await db.addCredits(profile.id, credits, `Refund: send failed (${msg.id})`);
      msg = await db.updateMessage(msg.id, {
        status: 'failed', error_code: err.code ? String(err.code) : 'send_failed', error_message: err.message, credits_charged: 0,
      });
      return { ok: false, http: 502, code: 'provider_error', message: err.message, message_row: msg, balance: refunded };
    }
  }

  // ================= status sync (callback + poller) + customer webhooks =================
  async function applyStatus(msg, latest) {
    if (!latest || latest.status === msg.status) return msg;
    const patch = { status: latest.status, error_code: latest.errorCode, error_message: latest.errorMessage };
    if (latest.status === 'failed' && msg.credits_charged > 0) {
      await db.addCredits(msg.user_id, msg.credits_charged, `Refund: message failed (${msg.id})`);
      patch.credits_charged = 0;
    }
    const updated = await db.updateMessage(msg.id, patch);
    const delivering = notify(updated).catch(() => {});
    if (config.awaitWebhooks) await delivering;
    return updated;
  }

  async function notify(msg) {
    const profile = await db.getProfile(msg.user_id);
    const url = msg.callback_url || profile?.webhook_url;
    if (!url || !isSafeWebhookUrl(url)) return;
    return webhooks.deliver(url, profile.webhook_secret, {
      event: 'message.status_updated',
      created_at: new Date().toISOString(),
      data: publicMessage(msg),
    });
  }

  async function syncPending() {
    const since = new Date(Date.now() - 3 * 24 * 3600_000).toISOString();
    const pending = await db.listPendingMessages(since);
    for (const m of pending) {
      try { await applyStatus(m, await sms.fetch(m.twilio_sid)); }
      catch (e) { console.warn('[sync]', m.id, e.message); }
    }
    return pending.length;
  }
  app.locals.syncPending = syncPending;

  // Twilio status callback. We never trust the posted status: we re-fetch it from Twilio.
  app.post('/twilio/status', wrap(async (req, res) => {
    const sid = req.body?.MessageSid;
    if (config.publicBaseUrl && !sms.validate(req.get('X-Twilio-Signature') || '', `${config.publicBaseUrl}/twilio/status`, req.body)) {
      return res.status(403).end();
    }
    const msg = sid && await db.getMessageBySid(sid);
    if (msg) await applyStatus(msg, await sms.fetch(sid));
    res.status(204).end();
  }));

  // ================= PUBLIC API (/v1) — API key auth =================
  const v1 = express.Router();
  const apiError = (res, http, code, message) => res.status(http).json({ error: { code, message } });

  v1.use(wrap(async (req, res, next) => {
    const raw = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!raw.startsWith('pt_live_')) return apiError(res, 401, 'unauthorized', 'Send your API key as: Authorization: Bearer pt_live_...');
    const key = await db.findKeyByHash(hashKey(raw));
    if (!key) return apiError(res, 401, 'unauthorized', 'Invalid or revoked API key');
    if (!apiLimit(key.id)) return apiError(res, 429, 'rate_limited', `Max ${config.apiRateLimit ?? 60} requests per minute`);
    const profile = await db.getProfile(key.user_id);
    if (!profile) return apiError(res, 401, 'unauthorized', 'Account not found');
    req.apiKey = key;
    req.profile = profile;
    db.touchKey(key.id).catch(() => {});
    next();
  }));

  v1.post('/messages', wrap(async (req, res) => {
    const { to, body, callback_url } = req.body || {};
    if (typeof to !== 'string' || !to) return apiError(res, 400, 'invalid_request', '"to" is required (one number per request)');
    if (typeof body !== 'string' || !body.trim()) return apiError(res, 400, 'invalid_request', '"body" is required');
    if (body.length > 1600) return apiError(res, 400, 'invalid_request', '"body" is longer than 1600 characters');
    if (callback_url != null && !isSafeWebhookUrl(callback_url)) return apiError(res, 400, 'invalid_request', '"callback_url" must be a public http(s) URL');

    const r = await sendForUser({
      profile: req.profile, to, body: body.trim(), source: 'api', apiKeyId: req.apiKey.id, callbackUrl: callback_url || null,
    });
    if (!r.ok) return apiError(res, r.http, r.code, r.message);
    res.status(201).json({ ...publicMessage(r.message), credits_remaining: r.balance });
  }));

  v1.get('/messages/:id', wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) return apiError(res, 404, 'not_found', 'Message not found');
    const m = await db.getMessage(req.profile.id, req.params.id);
    if (!m) return apiError(res, 404, 'not_found', 'Message not found');
    res.json(publicMessage(m));
  }));

  v1.get('/messages', wrap(async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const rows = await db.listMessages({ userId: req.profile.id, limit });
    res.json({ data: rows.map(publicMessage) });
  }));

  v1.get('/balance', wrap(async (req, res) => {
    res.json({ credits: req.profile.credits, status: req.profile.status });
  }));

  app.use('/v1', v1);

  // ================= PORTAL API (/api) — Supabase session auth =================
  app.get('/api/config', (req, res) => res.json({
    supabaseUrl: config.supabaseUrl,
    supabasePublishableKey: config.supabasePublishableKey,
    apiBaseUrl: config.publicBaseUrl || null,
  }));

  const requireUser = wrap(async (req, res, next) => {
    const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const user = await db.getUserFromToken(token);
    if (!user) return res.status(401).json({ error: 'Please sign in again' });
    const profile = await db.getProfile(user.id);
    if (!profile) return res.status(403).json({ error: 'Profile not found. Did you run supabase/schema.sql?' });
    req.user = user;
    req.profile = profile;
    next();
  });
  const requireAdmin = (req, res, next) =>
    req.profile?.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only' });

  // Scheduled safety net for delivery statuses (Vercel Cron sends "Authorization: Bearer $CRON_SECRET")
  app.get('/api/cron/sync', wrap(async (req, res) => {
    if (!config.cronSecret || req.get('Authorization') !== `Bearer ${config.cronSecret}`) return res.status(401).json({ error: 'Unauthorized' });
    res.json({ checked: await syncPending() });
  }));

  const portal = express.Router();
  portal.use(requireUser);

  portal.get('/me', wrap(async (req, res) => {
    const [messages, keys, trial] = await Promise.all([
      db.listMessages({ userId: req.profile.id, limit: 1000 }),
      db.listKeys(req.profile.id),
      sms.isTrial(),
    ]);
    res.json({
      profile: req.profile,
      stats: summarize(messages),
      activity: lastNDays(messages),
      recent: messages.slice(0, 6).map(publicMessage),
      activeKeys: keys.filter((k) => !k.revoked_at).length,
      trial,
      trialTemplates: trial ? TRIAL_TEMPLATES : [],
    });
  }));

  portal.patch('/me', wrap(async (req, res) => {
    const patch = {};
    for (const f of ['full_name', 'company', 'phone']) {
      if (req.body?.[f] !== undefined) patch[f] = String(req.body[f]).slice(0, 120).trim() || null;
    }
    if (req.body?.webhook_url !== undefined) {
      const url = String(req.body.webhook_url || '').trim();
      if (url && !isSafeWebhookUrl(url)) return res.status(400).json({ error: 'Webhook URL must be a public http(s) address' });
      patch.webhook_url = url || null;
    }
    res.json({ profile: await db.updateProfile(req.profile.id, patch) });
  }));

  portal.post('/me/webhook-secret', wrap(async (req, res) => {
    const secret = generateApiKey().hash.slice(0, 32);
    res.json({ profile: await db.updateProfile(req.profile.id, { webhook_secret: secret }) });
  }));

  portal.post('/me/webhook-test', wrap(async (req, res) => {
    const url = req.profile.webhook_url;
    if (!url) return res.status(400).json({ error: 'Save a webhook URL first' });
    if (!isSafeWebhookUrl(url)) return res.status(400).json({ error: 'Webhook URL must be a public http(s) address' });
    let status = 0;
    try {
      status = await webhooks.post(url, req.profile.webhook_secret, {
        event: 'webhook.test', created_at: new Date().toISOString(), data: { message: 'Hello from Purpose Technology' },
      });
    } catch (e) {
      return res.json({ ok: false, status: 0, error: e.message });
    }
    res.json({ ok: status >= 200 && status < 300, status });
  }));

  portal.get('/keys', wrap(async (req, res) => res.json({ keys: await db.listKeys(req.profile.id) })));

  portal.post('/keys', wrap(async (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 60) || 'Default key';
    const existing = (await db.listKeys(req.profile.id)).filter((k) => !k.revoked_at);
    if (existing.length >= MAX_KEYS) return res.status(400).json({ error: `You can have up to ${MAX_KEYS} active keys` });
    const { key, prefix, hash } = generateApiKey();
    const row = await db.createKey({ user_id: req.profile.id, name, prefix, key_hash: hash });
    res.status(201).json({ key: row, secret: key }); // secret is shown once only
  }));

  portal.delete('/keys/:id', wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'Key not found' });
    const r = await db.revokeKey(req.profile.id, req.params.id);
    if (!r) return res.status(404).json({ error: 'Key not found' });
    res.json({ ok: true });
  }));

  portal.get('/messages', wrap(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 200, 1000);
    res.json({ messages: (await db.listMessages({ userId: req.profile.id, limit })).map(publicMessage) });
  }));

  portal.get('/ledger', wrap(async (req, res) => res.json({ ledger: await db.listLedger(req.profile.id) })));

  portal.post('/send', wrap(async (req, res) => {
    if (!portalSendLimit(req.profile.id)) return res.status(429).json({ error: 'Too many sends, wait a minute' });
    const body = String(req.body?.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Message is empty' });
    if (body.length > 1600) return res.status(400).json({ error: 'Message is longer than 1600 characters' });
    const list = (Array.isArray(req.body?.to) ? req.body.to : String(req.body?.to || '').split(/[,;\n]/))
      .map((x) => String(x).trim()).filter(Boolean);
    if (!list.length) return res.status(400).json({ error: 'Add at least one recipient' });
    if (list.length > 50) return res.status(400).json({ error: 'Max 50 recipients per send' });

    const results = [];
    for (const to of list) {
      const r = await sendForUser({ profile: req.profile, to, body, source: 'portal' });
      results.push(r.ok ? { to, ok: true, message: publicMessage(r.message) } : { to, ok: false, error: r.message, code: r.code });
      if (r.code === 'insufficient_credits' || r.code === 'account_suspended') break;
      req.profile = (await db.getProfile(req.profile.id)) || req.profile;
    }
    res.json({ sent: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results });
  }));

  // ---------- admin ----------
  portal.get('/admin/customers', requireAdmin, wrap(async (req, res) => {
    const [profiles, messages] = await Promise.all([db.listProfiles(), db.listMessages({ limit: 5000 })]);
    const usage = {};
    for (const m of messages) {
      const u = (usage[m.user_id] ||= { sent: 0, credits_used: 0, last_sent_at: null });
      u.sent++;
      u.credits_used += m.credits_charged || 0;
      if (!u.last_sent_at || m.created_at > u.last_sent_at) u.last_sent_at = m.created_at;
    }
    res.json({
      customers: profiles.map(({ webhook_secret, ...p }) => ({ ...p, usage: usage[p.id] || { sent: 0, credits_used: 0, last_sent_at: null } })),
    });
  }));

  portal.post('/admin/customers/:id/credits', requireAdmin, wrap(async (req, res) => {
    const amount = Math.trunc(Number(req.body?.amount));
    if (!UUID.test(req.params.id) || !amount || Math.abs(amount) > 1_000_000) return res.status(400).json({ error: 'Enter a whole number of credits' });
    const reason = String(req.body?.reason || (amount > 0 ? 'Top-up' : 'Adjustment')).slice(0, 120);
    let balance;
    if (amount > 0) balance = await db.addCredits(req.params.id, amount, reason, req.profile.id);
    else {
      balance = await db.spendCredits(req.params.id, -amount, reason);
      if (balance < 0) return res.status(400).json({ error: 'Customer does not have that many credits (or is suspended)' });
    }
    res.json({ credits: balance });
  }));

  portal.patch('/admin/customers/:id', requireAdmin, wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'Not found' });
    const patch = {};
    if (['active', 'suspended'].includes(req.body?.status)) patch.status = req.body.status;
    if (!Object.keys(patch).length) return res.status(400).json({ error: 'Nothing to update' });
    if (req.params.id === req.profile.id && patch.status === 'suspended') return res.status(400).json({ error: "You can't suspend yourself" });
    const { webhook_secret, ...p } = await db.updateProfile(req.params.id, patch);
    res.json({ customer: p });
  }));

  portal.get('/admin/messages', requireAdmin, wrap(async (req, res) => {
    const [messages, profiles] = await Promise.all([db.listMessages({ limit: 500 }), db.listProfiles()]);
    const who = Object.fromEntries(profiles.map((p) => [p.id, p.company || p.full_name || p.email]));
    res.json({ messages: messages.map((m) => ({ ...publicMessage(m), customer: who[m.user_id] || '—' })) });
  }));

  portal.get('/admin/twilio', requireAdmin, wrap(async (req, res) => res.json(await sms.overview())));
  portal.get('/admin/numbers', requireAdmin, wrap(async (req, res) => res.json(await sms.numbers())));

  app.use('/api', portal);

  // ---------- errors ----------
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[error]', req.method, req.path, err.message);
    const isApi = req.path.startsWith('/v1');
    const twilioAuth = err.status === 401 || err.code === 20003;
    const msg = twilioAuth ? 'SMS provider authentication failed (check Twilio credentials in .env)' : 'Something went wrong';
    if (isApi) return res.status(500).json({ error: { code: 'server_error', message: msg } });
    res.status(500).json({ error: twilioAuth ? msg : err.message });
  });

  return app;
}
