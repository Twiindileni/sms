import { createClient } from '@supabase/supabase-js';

export let supabase = null;
export let appConfig = {};

export async function init() {
  const res = await fetch('/api/config');
  if (!res.ok) throw new Error('API server is not running (start it with npm run dev)');
  appConfig = await res.json();
  if (!appConfig.supabaseUrl || !appConfig.supabasePublishableKey) throw new Error('Supabase is not configured in .env');
  supabase = createClient(appConfig.supabaseUrl, appConfig.supabasePublishableKey);
  return appConfig;
}

export const apiBase = () => appConfig.apiBaseUrl || window.location.origin;

export async function api(path, { method = 'GET', body } = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  if (!res.ok) throw new Error(json.error?.message || json.error || `Request failed (${res.status})`);
  return json;
}

// SMS segment maths (GSM-7 vs Unicode)
const GSM = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
export function segmentInfo(text) {
  const gsm = GSM.test(text);
  const len = [...text].length;
  const segments = len === 0 ? 0 : len <= (gsm ? 160 : 70) ? 1 : Math.ceil(len / (gsm ? 153 : 67));
  return { len, segments, encoding: gsm ? 'GSM-7' : 'Unicode' };
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtDay = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
