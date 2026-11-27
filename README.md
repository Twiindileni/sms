# Purpose Technology · SMS API

Sell SMS to developers. Customers sign up, buy prepaid credits from you, create API keys and send SMS from their own apps. You manage everyone from the admin panel.

**Stack:** React (Vite) · Node.js/Express · Supabase (accounts + Postgres) · Twilio (delivery) · Vercel (hosting)

## What's inside
| For customers | For you (admin) |
|---|---|
| Sign up / sign in / reset password | **Customers**: balances, usage, add/remove credits, suspend |
| Overview: credits, sent/delivered/failed, 14-day chart | **All messages** from every customer |
| Send SMS from the portal | **Gateway**: Twilio account, balance, verified numbers |
| API keys (create, revoke; shown once, stored hashed) | |
| Webhooks with signed requests + test button | |
| Documentation with cURL / Node / PHP examples | |
| Profile, password, credit history | |

Public API: `POST /v1/messages`, `GET /v1/messages/:id`, `GET /v1/messages`, `GET /v1/balance` (auth: `Authorization: Bearer pt_live_…`).

Credits: 1 credit = 1 SMS part. Credits are deducted before sending and refunded automatically if Twilio rejects the message or it ends as `failed`.

## Setup
1. **Database**: in Supabase open **SQL Editor → New query**, paste `supabase/schema.sql`, click **Run**.
2. **Keys**: copy `.env.example` to `.env` and fill it in (Supabase keys are under **Project Settings → API**).
3. **Install & run**
   ```bash
   npm run setup
   npm run dev        # http://localhost:5173
   ```
4. **Make yourself admin**: sign up in the app, then run in the Supabase SQL editor:
   ```sql
   update public.sms_profiles set role = 'admin' where email = 'you@example.com';
   ```
   Refresh the app; the Admin section appears.

## Go live checklist
- Upgrade Twilio. A trial can only send Twilio's preset templates to verified numbers.
- Host it (any Node host or a VPS), set `PUBLIC_BASE_URL` to its https address, then `npm run build && npm start`.
- In Supabase **Authentication → URL Configuration**, set the Site URL to that address so confirmation emails link back correctly.
- Check the local rules for selling bulk SMS (sender IDs, opt-out, licensing) before onboarding paying customers.

## Deploy to Vercel
The React app is served as static files, and the API (`/api`, `/v1`, `/twilio`) runs as one serverless function (`api/index.js`). `vercel.json` already sets this up.

1. In Vercel: **Add New → Project → Import** this GitHub repo. Leave the build settings as they are; `vercel.json` provides them.
2. Under **Environment Variables**, add:

   | Name | Value |
   |---|---|
   | `TWILIO_ACCOUNT_SID` | `AC…` |
   | `TWILIO_AUTH_TOKEN` | your Twilio auth token |
   | `TWILIO_FROM_NUMBER` | your Twilio number, e.g. `+1…` |
   | `SUPABASE_URL` | `https://<project>.supabase.co` |
   | `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
   | `SUPABASE_SECRET_KEY` | `sb_secret_…` (secret) |
   | `CRON_SECRET` | any long random string (protects the daily status check) |
   | `PUBLIC_BASE_URL` | optional: your custom domain, e.g. `https://sms.purposetech.na` |

3. Click **Deploy**.
4. In Supabase, open **Authentication → URL Configuration** and set **Site URL** to your Vercel address (or custom domain), so sign-up and reset emails link back to it.

On Vercel, delivery statuses arrive instantly through Twilio callbacks to `/twilio/status`, which uses your production URL automatically. A daily cron (`/api/cron/sync`) catches anything that was missed.

Local development is unchanged: `npm run dev`.

## Tests
```bash
npm test                     # API flow with an in-memory DB and fake Twilio
```
