-- Kasirku White-Label Micro-Market POS — Supabase Schema (PostgreSQL)
-- Jalankan 1x di Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Semua nominal uang wajib INTEGER Rupiah penuh (tanpa float).

create extension if not exists "pgcrypto";

-- 1. Konfigurasi Toko White-Label
create table if not exists public.store_config (
  outlet_id text primary key,
  store_name text not null default 'Toko Sinar Jaya',
  address text not null default '',
  phone text not null default '',
  logo_url text not null default '',
  qris_image_url text not null default '',
  receipt_header text not null default 'Belanja hemat setiap hari',
  receipt_footer text not null default 'Simpan struk untuk penukaran maks 24 jam',
  paper_width text not null default '58mm' check (paper_width in ('58mm', '80mm')),
  show_logo boolean not null default true,
  show_cashier_name boolean not null default true,
  show_product_thumbs boolean not null default true,
  brand_color_hex text not null default '#7A1C2C',
  qris_mdr_bps integer not null default 70 check (qris_mdr_bps >= 0),
  updated_at timestamptz not null default now()
);

-- 2. Profil User & Role Many-to-Many (tepat 3 role: kasir, owner, maintainer)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id text not null check (role_id in ('kasir', 'owner', 'maintainer')),
  outlet_id text not null references public.store_config(outlet_id) on delete cascade,
  is_active boolean not null default true,
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, role_id, outlet_id)
);

-- Helper: cek role aktif user login
create or replace function public.has_role(p_outlet_id text, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid()
      and ur.outlet_id = p_outlet_id
      and ur.role_id = any(p_roles)
      and ur.is_active = true
      and ur.revoked_at is null
  );
$$;

-- Guard: minimal 1 owner aktif per outlet
create or replace function public.enforce_min_one_owner()
returns trigger
language plpgsql
as $$
declare
  active_owners integer;
begin
  if (old.role_id = 'owner' and old.is_active = true and old.revoked_at is null)
     and (new.is_active = false or new.revoked_at is not null) then
    select count(*) into active_owners
    from public.user_roles
    where outlet_id = old.outlet_id
      and role_id = 'owner'
      and is_active = true
      and revoked_at is null
      and user_id <> old.user_id;
    if active_owners < 1 then
      raise exception 'Minimal 1 owner aktif wajib dipertahankan untuk outlet %', old.outlet_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_min_one_owner on public.user_roles;
create trigger trg_min_one_owner
before update on public.user_roles
for each row execute function public.enforce_min_one_owner();

-- 3. Katalog Produk & Satuan Bertingkat (pcs / pak / dus)
create table if not exists public.products (
  product_id uuid primary key default gen_random_uuid(),
  outlet_id text not null references public.store_config(outlet_id) on delete cascade,
  name text not null,
  category text not null default 'Umum',
  base_unit text not null default 'pcs',
  current_stock_base integer not null default 0,
  wac_cost_base integer not null default 0 check (wac_cost_base >= 0),
  min_stock_base integer not null default 5,
  image_url text not null default '',
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.product_units (
  unit_id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(product_id) on delete cascade,
  unit_name text not null,
  barcode text not null default '',
  conversion_to_base integer not null default 1 check (conversion_to_base >= 1),
  sell_price integer not null check (sell_price >= 0),
  is_default boolean not null default false
);

-- 4. Ledger Append-Only (Sales, Sale Items, Stock Movements, Expenses, Audit Logs)
create table if not exists public.sales (
  sale_id uuid primary key default gen_random_uuid(),
  client_uuid text not null unique,
  outlet_id text not null references public.store_config(outlet_id),
  cashier_user_id uuid references auth.users(id),
  cashier_name text not null default '',
  payment_method text not null check (payment_method in ('CASH', 'QRIS')),
  status text not null default 'PAID' check (status in ('PAID', 'VOID', 'REFUND')),
  gross_total integer not null check (gross_total >= 0),
  discount_total integer not null default 0 check (discount_total >= 0),
  net_total integer not null check (net_total >= 0),
  mdr_fee integer not null default 0 check (mdr_fee >= 0),
  cogs_total integer not null default 0 check (cogs_total >= 0),
  cash_received integer not null default 0 check (cash_received >= 0),
  change_given integer not null default 0 check (change_given >= 0),
  created_at_device timestamptz not null default now(),
  received_at_server timestamptz not null default now()
);

create table if not exists public.sale_items (
  sale_item_id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(sale_id) on delete cascade,
  product_id uuid not null references public.products(product_id),
  product_name text not null,
  unit_name text not null,
  qty_unit integer not null check (qty_unit > 0),
  conversion_to_base integer not null check (conversion_to_base >= 1),
  qty_base integer not null check (qty_base > 0),
  sell_price_unit integer not null check (sell_price_unit >= 0),
  line_total integer not null check (line_total >= 0),
  wac_snapshot_base integer not null default 0 check (wac_snapshot_base >= 0),
  cogs_total integer not null default 0 check (cogs_total >= 0)
);

create table if not exists public.stock_movements (
  movement_id uuid primary key default gen_random_uuid(),
  client_uuid text not null unique,
  outlet_id text not null references public.store_config(outlet_id),
  product_id uuid not null references public.products(product_id),
  movement_type text not null check (movement_type in ('SALE', 'PURCHASE', 'OPNAME_ADJ', 'VOID_IN')),
  qty_base_delta integer not null,
  unit_cost_base integer not null default 0 check (unit_cost_base >= 0),
  wac_after_base integer not null default 0 check (wac_after_base >= 0),
  note text not null default '',
  actor_user_id uuid references auth.users(id),
  created_at_device timestamptz not null default now()
);

create table if not exists public.expenses (
  expense_id uuid primary key default gen_random_uuid(),
  client_uuid text not null unique,
  outlet_id text not null references public.store_config(outlet_id),
  category text not null default 'Operasional',
  amount integer not null check (amount > 0),
  note text not null default '',
  actor_user_id uuid references auth.users(id),
  created_at_device timestamptz not null default now()
);

create table if not exists public.shifts (
  shift_id uuid primary key default gen_random_uuid(),
  client_uuid text not null unique,
  outlet_id text not null references public.store_config(outlet_id),
  cashier_user_id uuid references auth.users(id),
  cashier_name text not null,
  opening_cash integer not null default 0 check (opening_cash >= 0),
  opening_note text not null default '',
  expected_cash integer not null default 0,
  closing_cash integer,
  variance integer,
  closing_note text not null default '',
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);

create table if not exists public.audit_logs (
  log_id uuid primary key default gen_random_uuid(),
  outlet_id text not null references public.store_config(outlet_id),
  actor_user_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 5. Enable Row Level Security (RLS)
alter table public.store_config enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.products enable row level security;
alter table public.product_units enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.expenses enable row level security;
alter table public.audit_logs enable row level security;

-- Store config: member boleh baca, hanya owner boleh ubah
create policy "config_read" on public.store_config for select
  using (public.has_role(outlet_id, array['kasir', 'owner', 'maintainer']));
create policy "config_owner_write" on public.store_config for all
  using (public.has_role(outlet_id, array['owner']))
  with check (public.has_role(outlet_id, array['owner']));

-- Products: member boleh baca, owner/maintainer boleh ubah
create policy "products_read" on public.products for select
  using (public.has_role(outlet_id, array['kasir', 'owner', 'maintainer']));
create policy "products_manage" on public.products for all
  using (public.has_role(outlet_id, array['owner', 'maintainer']))
  with check (public.has_role(outlet_id, array['owner', 'maintainer']));

create policy "product_units_read" on public.product_units for select
  using (exists (
    select 1 from public.products p
    where p.product_id = product_units.product_id
      and public.has_role(p.outlet_id, array['kasir', 'owner', 'maintainer'])
  ));
create policy "product_units_manage" on public.product_units for all
  using (exists (
    select 1 from public.products p
    where p.product_id = product_units.product_id
      and public.has_role(p.outlet_id, array['owner', 'maintainer'])
  ));

-- Sales & items: kasir/owner boleh insert & baca
create policy "sales_read" on public.sales for select
  using (public.has_role(outlet_id, array['kasir', 'owner']));
create policy "sales_insert" on public.sales for insert
  with check (public.has_role(outlet_id, array['kasir', 'owner']));

create policy "sale_items_read" on public.sale_items for select
  using (exists (
    select 1 from public.sales s
    where s.sale_id = sale_items.sale_id
      and public.has_role(s.outlet_id, array['kasir', 'owner'])
  ));
create policy "sale_items_insert" on public.sale_items for insert
  with check (exists (
    select 1 from public.sales s
    where s.sale_id = sale_items.sale_id
      and public.has_role(s.outlet_id, array['kasir', 'owner'])
  ));

-- Stock movements, expenses, audit_logs (append-only, tidak ada policy DELETE untuk siapapun!)
create policy "stock_read" on public.stock_movements for select
  using (public.has_role(outlet_id, array['kasir', 'owner', 'maintainer']));
create policy "stock_insert" on public.stock_movements for insert
  with check (public.has_role(outlet_id, array['kasir', 'owner', 'maintainer']));

create policy "expenses_read" on public.expenses for select
  using (public.has_role(outlet_id, array['owner']));
create policy "expenses_insert" on public.expenses for insert
  with check (public.has_role(outlet_id, array['kasir', 'owner']));

create policy "audit_read" on public.audit_logs for select
  using (public.has_role(outlet_id, array['owner', 'maintainer']));
create policy "audit_insert" on public.audit_logs for insert
  with check (public.has_role(outlet_id, array['kasir', 'owner', 'maintainer']));

-- User roles: user bisa lihat miliknya, owner bisa kelola semua
create policy "user_roles_self_or_owner" on public.user_roles for select
  using (user_id = auth.uid() or public.has_role(outlet_id, array['owner']));
create policy "user_roles_owner_manage" on public.user_roles for all
  using (public.has_role(outlet_id, array['owner']))
  with check (public.has_role(outlet_id, array['owner']));

-- Seed toko default (warna maroon #7A1C2C)
insert into public.store_config (outlet_id, store_name, address, phone, brand_color_hex)
values ('OUTLET-001', 'Toko Sinar Jaya', 'Jl. Melati No. 18, Bandung', '0812-3456-7890', '#7A1C2C')
on conflict (outlet_id) do nothing;
