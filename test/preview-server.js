// Local UI preview with fake data (no Supabase/Twilio needed): node test/preview-server.js
import express from 'express';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { createMemoryDb, createFakeSms } from './fakes.js';
import { generateApiKey } from '../server/util.js';

const A = '11111111-1111-4111-8111-111111111111', C = '22222222-2222-4222-8222-222222222222';
const db = createMemoryDb({ users: { 'tok-admin': { id: A, email: 'cleo@purposetech.na' }, 'tok-cust': { id: C, email: 'dev@kalahari-shop.na' } } });
db.addProfile({ id: A, email: 'cleo@purposetech.na', full_name: 'Cleo', company: 'Purpose Technology', role: 'admin', credits: 40 });
db.addProfile({ id: C, email: 'dev@kalahari-shop.na', full_name: 'Maria Nghipondoka', company: 'Kalahari Shop', credits: 482, webhook_url: 'https://kalahari-shop.na/hooks/sms' });
db.addProfile({ id: '33333333-3333-4333-8333-333333333333', email: 'it@etosha-clinic.na', full_name: 'Petrus Haufiku', company: 'Etosha Clinic', credits: 120 });
db.addProfile({ id: '44444444-4444-4444-8444-444444444444', email: 'hello@swakop-taxi.na', full_name: 'Anna Garises', status: 'suspended' });
const k = generateApiKey(); db._t.api_keys.push({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', user_id: C, name: 'Website production', prefix: k.prefix, key_hash: k.hash, created_at: new Date(Date.now() - 9e8).toISOString(), last_used_at: new Date().toISOString(), revoked_at: null });
const bodies = ['Your Kalahari Shop order #KS-2041 has shipped.', 'Your verification code is 482193.', 'Reminder: pick up your order today before 17:00.', 'Thank you for your payment of N$450.'];
const sts = ['delivered', 'delivered', 'delivered', 'failed', 'sent', 'delivered', 'undelivered'];
for (let i = 0; i < 40; i++) {
  const uid = i % 4 === 3 ? '33333333-3333-4333-8333-333333333333' : C;
  const t = new Date(Date.now() - (i % 13) * 864e5 - i * 3.6e6).toISOString();
  db._t.messages.push({ id: crypto.randomUUID(), user_id: uid, source: i % 3 ? 'api' : 'portal', twilio_sid: 'SM' + i, to_number: '+2648' + (11000000 + i * 7919), body: bodies[i % 4], segments: 1, credits_charged: sts[i % 7] === 'failed' ? 0 : 1, status: sts[i % 7], created_at: t, updated_at: t });
}
db._t.ledger.push({ id: 1, user_id: C, delta: 500, reason: 'EFT N$250 – INV-014', created_at: new Date(Date.now() - 1e9).toISOString() }, { id: 2, user_id: C, delta: -1, reason: 'SMS to +264811234567', created_at: new Date().toISOString() });
const sms = createFakeSms({ trial: process.env.TRIAL === '1' });
const app = createApp({ db, sms, webhooks: { deliver: async () => 200, post: async () => 200 }, config: { supabaseUrl: 'http://mock-supabase.test', supabasePublishableKey: 'sb_publishable_mock' } });
app.use(express.static(path.resolve('client/dist')));
app.listen(4100, () => console.log('preview on :4100'));
