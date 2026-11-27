// In-memory stand-ins for Supabase and Twilio (tests + local UI preview only)
import crypto from 'node:crypto';

export function createMemoryDb({ users = {} } = {}) {
  const t = { profiles: [], api_keys: [], messages: [], ledger: [] };
  const now = () => new Date().toISOString();
  const pick = (r, cols) => Object.fromEntries(cols.map((c) => [c, r[c]]));
  const KEY_COLS = ['id', 'name', 'prefix', 'created_at', 'last_used_at', 'revoked_at'];
  const db = {
    _t: t,
    addProfile(p) {
      const row = { role: 'customer', status: 'active', credits: 0, webhook_url: null, webhook_secret: crypto.randomUUID().replace(/-/g, ''), created_at: now(), ...p };
      t.profiles.push(row); return row;
    },
    async getUserFromToken(token) { return users[token] || null; },
    async getProfile(id) { return t.profiles.find((p) => p.id === id) || null; },
    async updateProfile(id, patch) { const p = t.profiles.find((x) => x.id === id); Object.assign(p, patch); return { ...p }; },
    async listProfiles() { return [...t.profiles]; },
    async listKeys(userId) { return t.api_keys.filter((k) => k.user_id === userId).map((k) => pick(k, KEY_COLS)); },
    async createKey(row) { const k = { id: crypto.randomUUID(), created_at: now(), last_used_at: null, revoked_at: null, ...row }; t.api_keys.push(k); return pick(k, KEY_COLS); },
    async revokeKey(userId, id) { const k = t.api_keys.find((x) => x.id === id && x.user_id === userId && !x.revoked_at); if (!k) return null; k.revoked_at = now(); return { id }; },
    async findKeyByHash(h) { return t.api_keys.find((k) => k.key_hash === h && !k.revoked_at) || null; },
    async touchKey(id) { const k = t.api_keys.find((x) => x.id === id); if (k) k.last_used_at = now(); },
    async spendCredits(uid, n, reason) {
      const p = t.profiles.find((x) => x.id === uid);
      if (!p || p.status !== 'active' || p.credits < n) return -1;
      p.credits -= n; t.ledger.push({ id: t.ledger.length + 1, user_id: uid, delta: -n, reason, created_at: now() }); return p.credits;
    },
    async addCredits(uid, n, reason, by = null) {
      const p = t.profiles.find((x) => x.id === uid); p.credits += n;
      t.ledger.push({ id: t.ledger.length + 1, user_id: uid, delta: n, reason, created_by: by, created_at: now() }); return p.credits;
    },
    async listLedger(uid) { return t.ledger.filter((l) => l.user_id === uid).reverse(); },
    async insertMessage(row) { const m = { id: crypto.randomUUID(), twilio_sid: null, error_code: null, error_message: null, created_at: now(), updated_at: now(), ...row }; t.messages.push(m); return { ...m }; },
    async updateMessage(id, patch) { const m = t.messages.find((x) => x.id === id); Object.assign(m, patch, { updated_at: now() }); return { ...m }; },
    async getMessage(uid, id) { return t.messages.find((m) => m.id === id && m.user_id === uid) || null; },
    async getMessageBySid(sid) { return t.messages.find((m) => m.twilio_sid === sid) || null; },
    async listMessages({ userId, limit = 200 } = {}) {
      return t.messages.filter((m) => !userId || m.user_id === userId).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, limit);
    },
    async listPendingMessages() { return t.messages.filter((m) => ['queued', 'accepted', 'sending', 'sent'].includes(m.status) && m.twilio_sid); },
  };
  return db;
}

export function createFakeSms({ trial = false } = {}) {
  const sent = [];
  const statuses = {};
  return {
    sent, statuses, from: '+15550000000', authMode: 'fake',
    trial,
    async isTrial() { return this.trial; },
    async send({ to, body }) {
      if (to === '+264000000000') { const e = new Error('Unreachable number'); e.code = 21211; throw e; }
      const sid = 'SM' + crypto.randomBytes(16).toString('hex');
      sent.push({ sid, to, body }); statuses[sid] = 'queued';
      return { sid, status: 'queued', segments: 1 };
    },
    async fetch(sid) { return { sid, status: statuses[sid], errorCode: statuses[sid] === 'failed' ? '30008' : null, errorMessage: statuses[sid] === 'failed' ? 'Unknown error' : null }; },
    validate() { return true; },
    async overview() { return { account: { name: 'Purpose', type: trial ? 'Trial' : 'Full', status: 'active' }, balance: { amount: '14.35', currency: 'USD' }, fromNumber: this.from, sentTotal: sent.length, segmentsTotal: sent.length }; },
    async numbers() { return { fromNumber: this.from, owned: [], verified: [{ number: '+264811234567', name: 'Owner' }] }; },
  };
}
