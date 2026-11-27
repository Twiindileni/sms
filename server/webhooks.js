// Customer webhooks: signed POSTs with retries.
import crypto from 'node:crypto';

export function sign(secret, timestamp, body) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

// Blocks obvious internal targets so customers can't make your server call your own network.
// Set ALLOW_PRIVATE_WEBHOOKS=true only for local testing.
export function isSafeWebhookUrl(raw, { allowPrivate = process.env.ALLOW_PRIVATE_WEBHOOKS === 'true' } = {}) {
  try {
    const u = new URL(raw);
    if (!['https:', 'http:'].includes(u.protocol) || u.href.length > 500) return false;
    if (allowPrivate) return true;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h === '0.0.0.0' || h === '::1') return false;
    const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (m) {
      const [a, b] = [Number(m[1]), Number(m[2])];
      if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127)) return false;
    }
    if (/^(fc|fd|fe80)/.test(h)) return false;
    return true;
  } catch {
    return false;
  }
}

export function createWebhookSender({ fetchImpl = fetch, retries = [0, 5_000, 30_000], log = console } = {}) {
  async function post(url, secret, event) {
    const body = JSON.stringify(event);
    const ts = Math.floor(Date.now() / 1000).toString();
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'PurposeTechnology-Webhooks/1.0',
        'X-PT-Timestamp': ts,
        'X-PT-Signature': sign(secret, ts, body),
      },
      body,
      signal: AbortSignal.timeout(8_000),
    });
    return res.status;
  }

  // Fire and forget with retries; resolves with the final HTTP status (or 0)
  async function deliver(url, secret, event) {
    for (let i = 0; i < retries.length; i++) {
      if (retries[i]) await new Promise((r) => setTimeout(r, retries[i]));
      try {
        const status = await post(url, secret, event);
        if (status >= 200 && status < 300) return status;
        log.warn?.(`[webhook] ${url} -> ${status} (attempt ${i + 1})`);
        if (status >= 400 && status < 500 && status !== 429) return status; // don't retry client errors
      } catch (e) {
        log.warn?.(`[webhook] ${url} failed: ${e.message} (attempt ${i + 1})`);
      }
    }
    return 0;
  }

  return { deliver, post };
}
