// Builds the app from environment variables. Shared by the local server (index.js) and Vercel (api/index.js).
import { createApp } from './app.js';
import { createSupabaseDb } from './db-supabase.js';
import { createTwilioSms } from './sms-twilio.js';
import { createWebhookSender } from './webhooks.js';

export function missingEnv(env = process.env) {
  return [
    ['TWILIO_ACCOUNT_SID', env.TWILIO_ACCOUNT_SID],
    ['TWILIO_AUTH_TOKEN (or TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET)', env.TWILIO_AUTH_TOKEN || (env.TWILIO_API_KEY_SID && env.TWILIO_API_KEY_SECRET)],
    ['TWILIO_FROM_NUMBER', env.TWILIO_FROM_NUMBER],
    ['SUPABASE_URL', env.SUPABASE_URL],
    ['SUPABASE_PUBLISHABLE_KEY', env.SUPABASE_PUBLISHABLE_KEY],
    ['SUPABASE_SECRET_KEY', env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY],
  ].filter(([, v]) => !v).map(([k]) => k);
}

export function createFromEnv(env = process.env, { serverless = false } = {}) {
  const missing = missingEnv(env);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')}`);

  // On Vercel, fall back to the deployment URL so Twilio can send delivery callbacks.
  const vercelUrl = env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL;
  const config = {
    supabaseUrl: env.SUPABASE_URL,
    supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY,
    publicBaseUrl: (env.PUBLIC_BASE_URL || (serverless && vercelUrl ? `https://${vercelUrl}` : '')).replace(/\/+$/, '') || null,
    defaultCountryCode: env.DEFAULT_COUNTRY_CODE || '264',
    creditsPerSegment: Number(env.CREDITS_PER_SMS || 1),
    apiRateLimit: Number(env.API_RATE_LIMIT_PER_MIN || 60),
    cronSecret: env.CRON_SECRET || null,
    // Serverless functions stop after responding, so webhooks are awaited with short retries.
    awaitWebhooks: serverless,
  };

  const db = createSupabaseDb({ url: env.SUPABASE_URL, serviceKey: env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY });
  const sms = createTwilioSms({
    accountSid: env.TWILIO_ACCOUNT_SID,
    authToken: env.TWILIO_AUTH_TOKEN,
    apiKeySid: env.TWILIO_API_KEY_SID,
    apiKeySecret: env.TWILIO_API_KEY_SECRET,
    from: env.TWILIO_FROM_NUMBER,
  });
  const webhooks = createWebhookSender(serverless ? { retries: [0, 2_000] } : {});
  const app = createApp({ db, sms, webhooks, config });
  return { app, sms, config };
}
