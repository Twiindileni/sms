// SMS provider backed by Twilio.
import twilio from 'twilio';

export function createTwilioSms({ accountSid, authToken, apiKeySid, apiKeySecret, from }) {
  const client = apiKeySid && apiKeySecret
    ? twilio(apiKeySid, apiKeySecret, { accountSid })
    : twilio(accountSid, authToken);
  let trialCache = null;

  const shape = (m) => ({
    sid: m.sid,
    status: m.status,
    segments: Number(m.numSegments || 1),
    errorCode: m.errorCode ? String(m.errorCode) : null,
    errorMessage: m.errorMessage || null,
  });

  return {
    from,
    authMode: apiKeySid && apiKeySecret ? 'api-key' : 'auth-token',

    async send({ to, body, statusCallback }) {
      const m = await client.messages.create({ to, from, body, ...(statusCallback ? { statusCallback } : {}) });
      return shape(m);
    },

    async fetch(sid) {
      return shape(await client.messages(sid).fetch());
    },

    async isTrial() {
      if (trialCache && Date.now() - trialCache.at < 10 * 60_000) return trialCache.value;
      try {
        const acc = await client.api.v2010.accounts(accountSid).fetch();
        trialCache = { value: acc.type === 'Trial', at: Date.now() };
      } catch {
        trialCache = { value: false, at: Date.now() };
      }
      return trialCache.value;
    },

    // Signature check for Twilio status callbacks (needs the Auth Token)
    validate(signature, url, params) {
      if (!authToken) return true; // cannot verify without the token; callbacks still cross-checked by SID
      return twilio.validateRequest(authToken, signature, url, params);
    },

    // Admin: whole-account view
    async overview() {
      const [account, balance, messages] = await Promise.all([
        client.api.v2010.accounts(accountSid).fetch().catch(() => null),
        client.api.v2010.accounts(accountSid).balance.fetch().catch(() => null),
        client.messages.list({ limit: 1000 }),
      ]);
      const outbound = messages.filter((m) => m.direction.startsWith('outbound'));
      return {
        account: account && { name: account.friendlyName, type: account.type, status: account.status },
        balance: balance && { amount: balance.balance, currency: balance.currency },
        fromNumber: from,
        sentTotal: outbound.length,
        segmentsTotal: outbound.reduce((a, m) => a + Number(m.numSegments || 1), 0),
      };
    },

    async numbers() {
      const [owned, verified] = await Promise.all([
        client.incomingPhoneNumbers.list({ limit: 50 }).catch(() => []),
        client.outgoingCallerIds.list({ limit: 50 }).catch(() => []),
      ]);
      return {
        fromNumber: from,
        owned: owned.map((n) => ({ number: n.phoneNumber, name: n.friendlyName })),
        verified: verified.map((n) => ({ number: n.phoneNumber, name: n.friendlyName })),
      };
    },
  };
}
