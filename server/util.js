import crypto from 'node:crypto';

// ---------- phone numbers ----------
export function normalizeNumber(raw, defaultCountry = '264') {
  let n = String(raw ?? '').trim().replace(/[\s\-().]/g, '');
  if (!n) return null;
  if (n.startsWith('00')) n = '+' + n.slice(2);
  if (n.startsWith('0')) n = '+' + defaultCountry + n.slice(1); // 081... -> +26481...
  if (!n.startsWith('+')) n = '+' + n;
  return /^\+\d{8,15}$/.test(n) ? n : null;
}

// ---------- SMS segment maths (GSM-7 vs Unicode) ----------
const GSM = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
export function segmentCount(text) {
  const len = [...String(text)].length;
  if (!len) return 0;
  const gsm = GSM.test(text);
  return len <= (gsm ? 160 : 70) ? 1 : Math.ceil(len / (gsm ? 153 : 67));
}

// Twilio trial accounts may only send these predefined template ids as the body.
export const TRIAL_TEMPLATES = [
  'sms_order_confirmation', 'sms_appointment_reminders', 'sms_delivery_updates',
  'sms_customer_support', 'sms_marketing_promotions', 'sms_2fa',
];

// ---------- API keys ----------
export function generateApiKey() {
  const key = 'pt_live_' + crypto.randomBytes(24).toString('base64url');
  return { key, prefix: key.slice(0, 14), hash: hashKey(key) };
}
export const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

// ---------- statuses ----------
export const PENDING = ['queued', 'accepted', 'sending', 'sent', 'scheduled'];
export const FINAL = ['delivered', 'undelivered', 'failed', 'canceled', 'read'];

// Shape returned to API customers (never includes internal ids/keys)
export function publicMessage(m) {
  return {
    id: m.id,
    to: m.to_number,
    body: m.body,
    status: m.status,
    segments: m.segments,
    credits_charged: m.credits_charged,
    error_code: m.error_code ?? null,
    error_message: m.error_message ?? null,
    source: m.source,
    created_at: m.created_at,
    updated_at: m.updated_at,
  };
}

// ---------- tiny in-memory rate limiter (per key / per user) ----------
export function rateLimiter({ perMinute }) {
  const hits = new Map();
  return (id) => {
    const now = Date.now();
    const arr = (hits.get(id) || []).filter((t) => now - t < 60_000);
    if (arr.length >= perMinute) { hits.set(id, arr); return false; }
    arr.push(now); hits.set(id, arr);
    return true;
  };
}

export function lastNDays(messages, n = 14) {
  const days = [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    days.push({ date: d.toISOString().slice(0, 10), sent: 0, failed: 0 });
  }
  const by = Object.fromEntries(days.map((d) => [d.date, d]));
  for (const m of messages) {
    const k = new Date(m.created_at); k.setHours(0, 0, 0, 0);
    const b = by[k.toISOString().slice(0, 10)];
    if (!b) continue;
    if (['failed', 'undelivered'].includes(m.status)) b.failed++; else b.sent++;
  }
  return days;
}

export function summarize(messages) {
  const c = (list) => messages.filter((m) => list.includes(m.status)).length;
  return {
    total: messages.length,
    delivered: c(['delivered', 'read']),
    pending: c(PENDING),
    failed: c(['failed', 'undelivered', 'canceled']),
    credits_used: messages.reduce((a, m) => a + (m.credits_charged || 0), 0),
  };
}
