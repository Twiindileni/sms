// Data layer backed by Supabase (service role — bypasses RLS, server only).
import { createClient } from '@supabase/supabase-js';

export function createSupabaseDb({ url, serviceKey }) {
  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const one = async (q) => {
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return data;
  };

  return {
    async getUserFromToken(token) {
      if (!token) return null;
      const { data, error } = await sb.auth.getUser(token);
      if (error || !data?.user) return null;
      return { id: data.user.id, email: data.user.email };
    },

    // profiles
    getProfile: (id) => one(sb.from('sms_profiles').select('*').eq('id', id).maybeSingle()),
    updateProfile: (id, patch) => one(sb.from('sms_profiles').update(patch).eq('id', id).select('*').single()),
    listProfiles: () => one(sb.from('sms_profiles').select('*').order('created_at', { ascending: false })),

    // api keys
    listKeys: (userId) => one(sb.from('sms_api_keys').select('id,name,prefix,created_at,last_used_at,revoked_at')
      .eq('user_id', userId).order('created_at', { ascending: false })),
    createKey: (row) => one(sb.from('sms_api_keys').insert(row).select('id,name,prefix,created_at,last_used_at,revoked_at').single()),
    revokeKey: (userId, id) => one(sb.from('sms_api_keys').update({ revoked_at: new Date().toISOString() })
      .eq('id', id).eq('user_id', userId).is('revoked_at', null).select('id').maybeSingle()),
    findKeyByHash: (hash) => one(sb.from('sms_api_keys').select('*').eq('key_hash', hash).is('revoked_at', null).maybeSingle()),
    touchKey: (id) => one(sb.from('sms_api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', id)),

    // credits (atomic SQL functions)
    spendCredits: (userId, amount, reason) => one(sb.rpc('sms_spend_credits', { p_user: userId, p_amount: amount, p_reason: reason })),
    addCredits: (userId, amount, reason, by = null) => one(sb.rpc('sms_add_credits', { p_user: userId, p_amount: amount, p_reason: reason, p_by: by })),
    listLedger: (userId, limit = 100) => one(sb.from('sms_credit_ledger').select('*').eq('user_id', userId)
      .order('created_at', { ascending: false }).limit(limit)),

    // messages
    insertMessage: (row) => one(sb.from('sms_messages').insert(row).select('*').single()),
    updateMessage: (id, patch) => one(sb.from('sms_messages').update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id).select('*').single()),
    getMessage: (userId, id) => one(sb.from('sms_messages').select('*').eq('id', id).eq('user_id', userId).maybeSingle()),
    getMessageBySid: (sid) => one(sb.from('sms_messages').select('*').eq('twilio_sid', sid).maybeSingle()),
    listMessages: ({ userId, limit = 200 } = {}) => {
      let q = sb.from('sms_messages').select('*').order('created_at', { ascending: false }).limit(limit);
      if (userId) q = q.eq('user_id', userId);
      return one(q);
    },
    listPendingMessages: (sinceIso) => one(sb.from('sms_messages').select('*')
      .in('status', ['queued', 'accepted', 'sending', 'sent', 'scheduled'])
      .not('twilio_sid', 'is', null).gte('created_at', sinceIso).limit(200)),
  };
}
