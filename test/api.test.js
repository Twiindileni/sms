import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { sign, isSafeWebhookUrl } from '../server/webhooks.js';
import { segmentCount, normalizeNumber } from '../server/util.js';
import { createMemoryDb, createFakeSms } from './fakes.js';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const CUST = '22222222-2222-4222-8222-222222222222';

async function setup({ trial = false } = {}) {
  const db = createMemoryDb({ users: { 'tok-admin': { id: ADMIN, email: 'owner@pt.na' }, 'tok-cust': { id: CUST, email: 'dev@acme.na' } } });
  db.addProfile({ id: ADMIN, email: 'owner@pt.na', role: 'admin' });
  db.addProfile({ id: CUST, email: 'dev@acme.na', company: 'ACME' });
  const sms = createFakeSms({ trial });
  const hooks = [];
  const webhooks = { deliver: async (url, secret, ev) => { hooks.push({ url, secret, ev }); return 200; }, post: async () => 200 };
  const app = createApp({ db, sms, webhooks, config: { defaultCountryCode: '264', supabaseUrl: 'x', supabasePublishableKey: 'y' } });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, { token, body } = {}) => {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  return { db, sms, hooks, app, server, call };
}

test('utils', () => {
  assert.equal(normalizeNumber('081 123 4567'), '+264811234567');
  assert.equal(normalizeNumber('abc'), null);
  assert.equal(segmentCount('a'.repeat(160)), 1);
  assert.equal(segmentCount('a'.repeat(161)), 2);
  assert.equal(segmentCount('–'.repeat(71)), 2);
  assert.equal(isSafeWebhookUrl('https://example.com/hook'), true);
  assert.equal(isSafeWebhookUrl('http://localhost:3000'), false);
  assert.equal(isSafeWebhookUrl('http://192.168.1.10/x'), false);
  assert.equal(isSafeWebhookUrl('ftp://example.com'), false);
  assert.match(sign('s', '1', '{}'), /^sha256=[0-9a-f]{64}$/);
});

test('full customer flow: key → send → status → webhook → refund on failure', async () => {
  const { call, server, sms, hooks, app, db } = await setup();
  try {
    // unauthenticated portal
    assert.equal((await call('GET', '/api/me')).status, 401);
    // customer creates key
    const k = await call('POST', '/api/keys', { token: 'tok-cust', body: { name: 'Prod' } });
    assert.equal(k.status, 201);
    const key = k.json.secret;
    assert.match(key, /^pt_live_/);
    // no credits yet
    let r = await call('POST', '/v1/messages', { token: key, body: { to: '0811234567', body: 'Hello' } });
    assert.equal(r.status, 402);
    assert.equal(r.json.error.code, 'insufficient_credits');
    // customer cannot top up self
    assert.equal((await call('POST', `/api/admin/customers/${CUST}/credits`, { token: 'tok-cust', body: { amount: 100 } })).status, 403);
    // admin tops up
    r = await call('POST', `/api/admin/customers/${CUST}/credits`, { token: 'tok-admin', body: { amount: 10, reason: 'Paid N$50' } });
    assert.equal(r.json.credits, 10);
    // send (2-part message costs 2)
    r = await call('POST', '/v1/messages', { token: key, body: { to: '0811234567', body: 'x'.repeat(200), callback_url: 'https://hooks.acme.na/sms' } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.to, '+264811234567');
    assert.equal(r.json.credits_charged, 2);
    assert.equal(r.json.credits_remaining, 8);
    const id = r.json.id;
    // fetch it
    assert.equal((await call('GET', `/v1/messages/${id}`, { token: key })).json.status, 'queued');
    assert.equal((await call('GET', '/v1/balance', { token: key })).json.credits, 8);
    // delivered → webhook to per-message callback
    sms.statuses[sms.sent[0].sid] = 'delivered';
    await app.locals.syncPending();
    await new Promise((res) => setTimeout(res, 20));
    assert.equal(hooks.length, 1);
    assert.equal(hooks[0].url, 'https://hooks.acme.na/sms');
    assert.equal(hooks[0].ev.data.status, 'delivered');
    // second message fails → credits refunded
    r = await call('POST', '/v1/messages', { token: key, body: { to: '+264811111111', body: 'Hi' } });
    sms.statuses[sms.sent[1].sid] = 'failed';
    await app.locals.syncPending();
    assert.equal((await call('GET', '/v1/balance', { token: key })).json.credits, 8);
    // provider error → refunded immediately
    r = await call('POST', '/v1/messages', { token: key, body: { to: '+264000000000', body: 'Hi' } });
    assert.equal(r.status, 502);
    assert.equal((await call('GET', '/v1/balance', { token: key })).json.credits, 8);
    // invalid number / bad callback
    assert.equal((await call('POST', '/v1/messages', { token: key, body: { to: '12', body: 'Hi' } })).json.error.code, 'invalid_number');
    assert.equal((await call('POST', '/v1/messages', { token: key, body: { to: '0811111111', body: 'Hi', callback_url: 'http://127.0.0.1/x' } })).status, 400);
    // isolation: admin's view of another user's message via /v1 is not possible; customer can't read admin routes
    assert.equal((await call('GET', '/api/admin/customers', { token: 'tok-cust' })).status, 403);
    // portal stats
    const me = await call('GET', '/api/me', { token: 'tok-cust' });
    assert.equal(me.json.stats.total, 3);
    assert.equal(me.json.profile.credits, 8);
    // admin list
    const cs = await call('GET', '/api/admin/customers', { token: 'tok-admin' });
    const acme = cs.json.customers.find((c) => c.id === CUST);
    assert.equal(acme.usage.sent, 3);
    assert.equal(acme.webhook_secret, undefined);
    // suspend → API refuses
    await call('PATCH', `/api/admin/customers/${CUST}`, { token: 'tok-admin', body: { status: 'suspended' } });
    r = await call('POST', '/v1/messages', { token: key, body: { to: '0811111111', body: 'Hi' } });
    assert.equal(r.json.error.code, 'account_suspended');
    // revoke key → 401
    await call('PATCH', `/api/admin/customers/${CUST}`, { token: 'tok-admin', body: { status: 'active' } });
    await call('DELETE', `/api/keys/${k.json.key.id}`, { token: 'tok-cust' });
    assert.equal((await call('GET', '/v1/balance', { token: key })).status, 401);
    // ledger
    const ledger = db._t.ledger.filter((l) => l.user_id === CUST).map((l) => l.delta);
    assert.deepEqual(ledger, [10, -2, -1, 1, -1, 1]);
  } finally {
    server.close();
  }
});

test('trial mode requires Twilio template ids', async () => {
  const { call, server } = await setup({ trial: true });
  try {
    await call('POST', `/api/admin/customers/${CUST}/credits`, { token: 'tok-admin', body: { amount: 5 } });
    const key = (await call('POST', '/api/keys', { token: 'tok-cust', body: { name: 'k' } })).json.secret;
    let r = await call('POST', '/v1/messages', { token: key, body: { to: '0811234567', body: 'Custom text' } });
    assert.equal(r.json.error.code, 'trial_template_required');
    r = await call('POST', '/v1/messages', { token: key, body: { to: '0811234567', body: 'sms_order_confirmation' } });
    assert.equal(r.status, 201);
    assert.equal(r.json.credits_charged, 1);
    // portal send
    r = await call('POST', '/api/send', { token: 'tok-cust', body: { to: '0811111111, 0812222222', body: 'sms_2fa' } });
    assert.equal(r.json.sent, 2);
  } finally {
    server.close();
  }
});

test('profile + webhook settings', async () => {
  const { call, server } = await setup();
  try {
    let r = await call('PATCH', '/api/me', { token: 'tok-cust', body: { full_name: 'Dev', webhook_url: 'http://10.0.0.5/hook' } });
    assert.equal(r.status, 400);
    r = await call('PATCH', '/api/me', { token: 'tok-cust', body: { full_name: 'Dev', company: 'ACME', webhook_url: 'https://acme.na/hook', role: 'admin', credits: 999 } });
    assert.equal(r.json.profile.full_name, 'Dev');
    assert.equal(r.json.profile.role, 'customer');
    assert.equal(r.json.profile.credits, 0);
    const old = r.json.profile.webhook_secret;
    r = await call('POST', '/api/me/webhook-secret', { token: 'tok-cust' });
    assert.notEqual(r.json.profile.webhook_secret, old);
  } finally {
    server.close();
  }
});

test('cron sync route needs the secret; serverless awaits webhooks', async () => {
  const { createApp } = await import('../server/app.js');
  const db = createMemoryDb({ users: {} });
  db.addProfile({ id: CUST, email: 'dev@acme.na', credits: 5, webhook_url: 'https://acme.na/hook' });
  const sms = createFakeSms();
  const hooks = [];
  const webhooks = { deliver: async (u, s, ev) => { await new Promise((r) => setTimeout(r, 30)); hooks.push(ev); return 200; }, post: async () => 200 };
  const app = createApp({ db, sms, webhooks, config: { defaultCountryCode: '264', cronSecret: 's3cret', awaitWebhooks: true } });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/api/cron/sync`)).status, 401);
    const m = await db.insertMessage({ user_id: CUST, source: 'api', to_number: '+264811234567', body: 'x', segments: 1, credits_charged: 1, status: 'queued' });
    await db.updateMessage(m.id, { twilio_sid: 'SMx' });
    sms.statuses.SMx = 'delivered';
    const r = await fetch(`${base}/api/cron/sync`, { headers: { Authorization: 'Bearer s3cret' } });
    assert.equal(r.status, 200);
    assert.equal(hooks.length, 1); // delivered before the response returned
  } finally {
    server.close();
  }
});
