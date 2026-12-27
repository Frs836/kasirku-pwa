-- Migration: Better Auth tables, Notifications + Postgres Triggers + pg_cron,
-- Cash Drawer Ops, and Store Assets public bucket.

create extension if not exists "pgcrypto";
create extension if not exists "pg_cron";
create extension if not exists "pg_net";

-- 1. Better Auth Core Tables (PostgreSQL)
create table if not exists "user" (
  id text primary key,
  name text not null,
  email text not null unique,
  "emailVerified" boolean not null default false,
  image text,
  role text not null default 'kasir' check (role in ('kasir', 'owner', 'maintainer')),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists "session" (
  id text primary key,
  "expiresAt" timestamptz not null,
  token text not null unique,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user"(id) on delete cascade
);

create table if not exists "account" (
  id text primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user"(id) on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  scope text,
  password text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists "verification" (
  id text primary key,
  identifier text not null,
  value text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

-- 2. Extend store_config for white-label PWA & blind cash count
alter table public.store_config
  add column if not exists blind_cash_count boolean not null default false;

-- 3. Extend products for expiry date alert
alter table public.products
  add column if not exists expiry_date date;

-- 4. Extend sales for split payment support
alter table public.sales
  add column if not exists customer_name text not null default '',
  add column if not exists order_note text not null default '',
  add column if not exists split_cash_amount integer not null default 0,
  add column if not exists split_qris_amount integer not null default 0;

-- Allow SPLIT payment method
do $$
begin
  alter table public.sales drop constraint if exists sales_payment_method_check;
  alter table public.sales add constraint sales_payment_method_check
    check (payment_method in ('CASH', 'QRIS', 'SPLIT'));
exception when others then
  null;
end $$;

-- 5. Cash-In / Cash-Out Drawer Operations (non-sale cash movement)
create table if not exists public.cash_drawer_ops (
  op_id uuid primary key default gen_random_uuid(),
  client_uuid text not null unique,
  outlet_id text not null references public.store_config(outlet_id) on delete cascade,
  shift_id text not null default '',
  op_type text not null check (op_type in ('CASH_IN', 'CASH_OUT')),
  amount integer not null check (amount > 0),
  note text not null default '',
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

-- 6. Notifications Table (Realtime in-app bell + cron summary + optional webhook)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  outlet_id text not null default 'OUTLET-001',
  category text not null check (category in ('SALE', 'SHIFT_OPEN', 'SHIFT_CLOSE', 'LOW_STOCK', 'DAILY_RECAP', 'EXPIRY')),
  title text not null,
  body text not null,
  metadata jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Make notifications readable in Realtime
do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when others then
  null;
end $$;

-- 7. Triggers for Instant Sale / Shift Open / Shift Close Notifications
create or replace function public.notify_on_sale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (outlet_id, category, title, body, metadata)
  values (
    new.outlet_id,
    'SALE',
    'Transaksi Baru — Rp' || to_char(new.net_total, 'FM999,999,999'),
    'Metode: ' || new.payment_method ||
      case when new.cashier_name <> '' then ' • Kasir: ' || new.cashier_name else '' end ||
      case when new.discount_total > 0 then ' • Diskon: Rp' || to_char(new.discount_total, 'FM999,999,999') else '' end,
    jsonb_build_object(
      'sale_id', new.sale_id,
      'client_uuid', new.client_uuid,
      'net_total', new.net_total,
      'payment_method', new.payment_method,
      'cashier_name', new.cashier_name
    )
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_sale on public.sales;
create trigger trg_notify_sale
after insert on public.sales
for each row execute function public.notify_on_sale();

create or replace function public.notify_on_shift()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.status = 'OPEN' then
    insert into public.notifications (outlet_id, category, title, body, metadata)
    values (
      new.outlet_id,
      'SHIFT_OPEN',
      'Shift Dibuka — ' || new.cashier_name,
      'Modal awal: Rp' || to_char(new.opening_cash, 'FM999,999,999') ||
        case when new.opening_note <> '' then ' • "' || new.opening_note || '"' else '' end,
      jsonb_build_object('shift_id', new.shift_id, 'opening_cash', new.opening_cash)
    );
  elsif tg_op = 'UPDATE' and old.status = 'OPEN' and new.status = 'CLOSED' then
    insert into public.notifications (outlet_id, category, title, body, metadata)
    values (
      new.outlet_id,
      'SHIFT_CLOSE',
      'Shift Ditutup — ' || new.cashier_name,
      'Expected: Rp' || to_char(coalesce(new.expected_cash, 0), 'FM999,999,999') ||
        ' • Fisik: Rp' || to_char(coalesce(new.closing_cash, 0), 'FM999,999,999') ||
        ' • Selisih: Rp' || to_char(coalesce(new.variance, 0), 'FM999,999,999') ||
        case when new.closing_note <> '' then ' • "' || new.closing_note || '"' else '' end,
      jsonb_build_object(
        'shift_id', new.shift_id,
        'expected_cash', new.expected_cash,
        'closing_cash', new.closing_cash,
        'variance', new.variance
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_shift on public.shifts;
create trigger trg_notify_shift
after insert or update on public.shifts
for each row execute function public.notify_on_shift();

-- 8. Helper SQL functions for pg_cron jobs
create or replace function public.check_low_stock_notifications()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec record;
  item_list text := '';
  low_count integer := 0;
begin
  for rec in
    select name, current_stock_base, base_unit
    from public.products
    where is_active = true and current_stock_base <= min_stock_base
    order by current_stock_base asc
    limit 10
  loop
    low_count := low_count + 1;
    item_list := item_list || case when item_list <> '' then ', ' else '' end ||
      rec.name || ' (' || rec.current_stock_base || ' ' || rec.base_unit || ')';
  end loop;

  if low_count > 0 then
    insert into public.notifications (outlet_id, category, title, body, metadata)
    values (
      'OUTLET-001',
      'LOW_STOCK',
      'Peringatan Stok Menipis (' || low_count || ' produk)',
      item_list,
      jsonb_build_object('count', low_count)
    );
  end if;
end;
$$;

create or replace function public.check_daily_recap_notifications()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  trx_count integer := 0;
  total_omzet integer := 0;
  total_cogs integer := 0;
begin
  select count(*), coalesce(sum(net_total), 0), coalesce(sum(cogs_total), 0)
  into trx_count, total_omzet, total_cogs
  from public.sales
  where status = 'PAID'
    and created_at_device >= date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';

  insert into public.notifications (outlet_id, category, title, body, metadata)
  values (
    'OUTLET-001',
    'DAILY_RECAP',
    'Rekap Harian — Rp' || to_char(total_omzet, 'FM999,999,999'),
    trx_count || ' transaksi • Estimasi laba kotor: Rp' || to_char(total_omzet - total_cogs, 'FM999,999,999'),
    jsonb_build_object('trx_count', trx_count, 'omzet', total_omzet, 'cogs', total_cogs)
  );
end;
$$;

-- 9. Schedule pg_cron jobs (idempotent unschedule before reschedule)
select cron.unschedule('kasirku_low_stock_hourly')
where exists (select 1 from cron.job where jobname = 'kasirku_low_stock_hourly');

select cron.unschedule('kasirku_daily_recap')
where exists (select 1 from cron.job where jobname = 'kasirku_daily_recap');

-- Every hour from 08:00-21:00 WIB (01:00-14:00 UTC)
select cron.schedule(
  'kasirku_low_stock_hourly',
  '0 1-14 * * *',
  $$select public.check_low_stock_notifications();$$
);

-- Daily recap at 21:30 WIB (14:30 UTC)
select cron.schedule(
  'kasirku_daily_recap',
  '30 14 * * *',
  $$select public.check_daily_recap_notifications();$$
);

-- 10. Public Storage Bucket for Store Logo & QRIS Images (used by dynamic PWA manifest)
insert into storage.buckets (id, name, public)
values ('store-assets', 'store-assets', true)
on conflict (id) do nothing;
