-- =====================================================================
-- Purpose Technology SMS API — Supabase schema
-- Run in Supabase: SQL Editor → New query → paste → Run.
-- Every object is prefixed "sms_" so it never clashes with other apps
-- in the same Supabase project. Safe to re-run.
-- =====================================================================

-- ---------- profiles (one per auth user) ----------
create table if not exists public.sms_profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  email          text not null,
  full_name      text,
  company        text,
  phone          text,
  role           text not null default 'customer' check (role in ('customer', 'admin')),
  status         text not null default 'active'   check (status in ('active', 'suspended')),
  credits        integer not null default 0 check (credits >= 0),
  webhook_url    text,
  webhook_secret text not null default replace(gen_random_uuid()::text, '-', ''),
  created_at     timestamptz not null default now()
);

-- ---------- API keys (only a SHA-256 hash is stored) ----------
create table if not exists public.sms_api_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.sms_profiles(id) on delete cascade,
  name         text not null,
  prefix       text not null,
  key_hash     text not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index if not exists sms_api_keys_user_idx on public.sms_api_keys(user_id);

-- ---------- messages ----------
create table if not exists public.sms_messages (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.sms_profiles(id) on delete cascade,
  api_key_id      uuid references public.sms_api_keys(id) on delete set null,
  source          text not null default 'api' check (source in ('api', 'portal')),
  twilio_sid      text unique,
  to_number       text not null,
  body            text not null,
  segments        integer not null default 1,
  credits_charged integer not null default 0,
  status          text not null default 'queued',
  error_code      text,
  error_message   text,
  callback_url    text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists sms_messages_user_idx   on public.sms_messages(user_id, created_at desc);
create index if not exists sms_messages_status_idx on public.sms_messages(status, created_at);

-- ---------- credit ledger (every top-up, spend and refund) ----------
create table if not exists public.sms_credit_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.sms_profiles(id) on delete cascade,
  delta      integer not null,
  reason     text not null,
  message_id uuid references public.sms_messages(id) on delete set null,
  created_by uuid references public.sms_profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists sms_ledger_user_idx on public.sms_credit_ledger(user_id, created_at desc);

-- ---------- create a profile when someone signs up ----------
create or replace function public.sms_handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.sms_profiles (id, email, full_name, company)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'company')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists sms_on_auth_user_created on auth.users;
create trigger sms_on_auth_user_created
  after insert on auth.users
  for each row execute function public.sms_handle_new_user();

-- Profiles for anyone who signed up before this script was run
insert into public.sms_profiles (id, email, full_name, company)
select u.id, u.email, u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'company'
from auth.users u
on conflict (id) do nothing;

-- ---------- atomic credit changes (server only) ----------
-- Spend: returns the new balance, or -1 if too low / suspended.
create or replace function public.sms_spend_credits(p_user uuid, p_amount integer, p_reason text)
returns integer language plpgsql security definer set search_path = public as $$
declare new_balance integer;
begin
  update public.sms_profiles set credits = credits - p_amount
   where id = p_user and status = 'active' and credits >= p_amount
  returning credits into new_balance;
  if new_balance is null then return -1; end if;
  insert into public.sms_credit_ledger (user_id, delta, reason) values (p_user, -p_amount, p_reason);
  return new_balance;
end $$;

-- Add (top-up or refund): returns the new balance.
create or replace function public.sms_add_credits(p_user uuid, p_amount integer, p_reason text, p_by uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare new_balance integer;
begin
  update public.sms_profiles set credits = credits + p_amount where id = p_user
  returning credits into new_balance;
  if new_balance is null then raise exception 'profile not found'; end if;
  insert into public.sms_credit_ledger (user_id, delta, reason, created_by) values (p_user, p_amount, p_reason, p_by);
  return new_balance;
end $$;

revoke all on function public.sms_spend_credits(uuid, integer, text)     from public, anon, authenticated;
revoke all on function public.sms_add_credits(uuid, integer, text, uuid) from public, anon, authenticated;
grant execute on function public.sms_spend_credits(uuid, integer, text)     to service_role;
grant execute on function public.sms_add_credits(uuid, integer, text, uuid) to service_role;

-- ---------- Row Level Security: customers may READ their own rows only ----------
alter table public.sms_profiles      enable row level security;
alter table public.sms_api_keys      enable row level security;
alter table public.sms_messages      enable row level security;
alter table public.sms_credit_ledger enable row level security;

drop policy if exists "sms own profile"  on public.sms_profiles;
drop policy if exists "sms own keys"     on public.sms_api_keys;
drop policy if exists "sms own messages" on public.sms_messages;
drop policy if exists "sms own ledger"   on public.sms_credit_ledger;
create policy "sms own profile"  on public.sms_profiles      for select using (auth.uid() = id);
create policy "sms own keys"     on public.sms_api_keys      for select using (auth.uid() = user_id);
create policy "sms own messages" on public.sms_messages      for select using (auth.uid() = user_id);
create policy "sms own ledger"   on public.sms_credit_ledger for select using (auth.uid() = user_id);

-- =====================================================================
-- Then make yourself admin:
--   update public.sms_profiles set role = 'admin' where email = 'you@example.com';
-- =====================================================================
