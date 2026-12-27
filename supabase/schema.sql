-- Rehber Oto Teknoloji — production database schema
-- Apply in a new Supabase project's SQL editor. PostgreSQL 15+ / Supabase Auth.
-- The MVP UI currently runs in local demo mode; this schema is the approved
-- multi-user persistence layer to connect before production use.

create extension if not exists pgcrypto;

create type public.member_role as enum ('admin', 'sales', 'service', 'viewer');
create type public.battery_status as enum ('stock', 'sold', 'returned', 'defective');
create type public.payment_type as enum ('collection', 'refund');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table public.battery_models (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  brand text not null,
  name text not null,
  model_code text not null,
  capacity text,
  technology text,
  voltage numeric(5,1) check (voltage > 0),
  cca integer check (cca > 0),
  polarity text,
  length_mm integer check (length_mm > 0),
  width_mm integer check (width_mm > 0),
  height_mm integer check (height_mm > 0),
  terminal_type text,
  default_warranty_months integer not null default 24 check (default_warranty_months between 1 and 120),
  reorder_level integer not null default 0 check (reorder_level >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index battery_models_org_brand_code_key on public.battery_models (organization_id, lower(btrim(brand)), lower(btrim(model_code)));

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  tax_no text,
  phone text,
  email text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_type text not null default 'individual' check (customer_type in ('individual', 'company')),
  name text not null,
  contact_person text,
  tax_no text,
  tax_office text,
  identity_no text,
  phone text,
  email text,
  address text,
  district text,
  city text,
  vehicle_plate text,
  payment_term_days integer not null default 0 check (payment_term_days >= 0),
  credit_limit numeric(12,2) not null default 0 check (credit_limit >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  plate text not null,
  brand text,
  model text,
  model_year integer check (model_year between 1900 and 2100),
  vin text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index vehicles_org_plate_key on public.vehicles (organization_id, upper(regexp_replace(plate, '[^a-zA-Z0-9]', '', 'g')));

create table public.battery_units (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  model_id uuid not null references public.battery_models(id) on delete restrict,
  supplier_id uuid references public.suppliers(id) on delete restrict,
  serial_number text not null,
  status public.battery_status not null default 'stock',
  purchase_date date not null,
  purchase_base_price numeric(12,2) not null check (purchase_base_price >= 0),
  purchase_discount_rate numeric(5,2) not null default 0 check (purchase_discount_rate between 0 and 100),
  purchase_discount_amount numeric(12,2) not null default 0 check (purchase_discount_amount >= 0),
  purchase_vat_rate numeric(5,2) not null default 20 check (purchase_vat_rate between 0 and 100),
  purchase_vat_amount numeric(12,2) not null default 0 check (purchase_vat_amount >= 0),
  cost_price numeric(12,2) not null check (cost_price >= 0),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index battery_units_org_serial_ci_key on public.battery_units (organization_id, lower(serial_number));
create index battery_units_stock_idx on public.battery_units (organization_id, model_id) where status = 'stock';

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  battery_unit_id uuid not null references public.battery_units(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  vehicle_id uuid references public.vehicles(id) on delete restrict,
  sale_date date not null,
  base_price numeric(12,2) not null check (base_price >= 0),
  discount_rate numeric(5,2) not null default 0 check (discount_rate between 0 and 100),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  vat_rate numeric(5,2) not null default 20 check (vat_rate between 0 and 100),
  vat_amount numeric(12,2) not null default 0 check (vat_amount >= 0),
  sale_price numeric(12,2) not null check (sale_price >= 0),
  invoice_no text,
  warranty_start date not null,
  warranty_end date not null,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (warranty_end >= warranty_start),
  unique (battery_unit_id)
);
create index sales_customer_idx on public.sales (organization_id, customer_id, sale_date desc);
create index sales_warranty_idx on public.sales (organization_id, warranty_end);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  payment_date date not null,
  amount numeric(12,2) not null check (amount > 0),
  payment_type public.payment_type not null default 'collection',
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index payments_customer_idx on public.payments (organization_id, customer_id, payment_date desc);

create table public.field_services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  vehicle_id uuid references public.vehicles(id) on delete restrict,
  service_date date not null,
  stage text not null default 'received' check (stage in ('received', 'enroute', 'arrived', 'completed')),
  stage_history jsonb not null default '[]'::jsonb,
  location text,
  road_fee numeric(12,2) not null default 0 check (road_fee >= 0),
  service_fee numeric(12,2) not null default 0 check (service_fee >= 0),
  fuel_cost numeric(12,2) not null default 0 check (fuel_cost >= 0),
  other_cost numeric(12,2) not null default 0 check (other_cost >= 0),
  notes text,
  created_at timestamptz not null default now()
);
create index field_services_customer_idx on public.field_services (organization_id, customer_id, service_date desc);

-- Structure reserved for cloud reversal support. Before connecting a cloud UI,
-- implement a server-side atomic reversal transaction and test concurrent sales.
create table public.transaction_reversals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('sale', 'payment', 'service')),
  transaction_id uuid not null,
  original_record jsonb not null,
  reason text not null check (length(trim(reason)) > 0),
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, transaction_type, transaction_id)
);

create function public.validate_field_service() returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.customers c where c.id = new.customer_id and c.organization_id = new.organization_id) then raise exception 'Müşteri işletmeye ait değil'; end if;
  if new.vehicle_id is not null and not exists (select 1 from public.vehicles v where v.id = new.vehicle_id and v.customer_id = new.customer_id and v.organization_id = new.organization_id) then raise exception 'Araç müşteriye veya işletmeye ait değil'; end if;
  return new;
end; $$;
create trigger field_service_validate before insert or update on public.field_services for each row execute function public.validate_field_service();

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  entity_type text not null,
  entity_id uuid,
  message text,
  event_at timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (organization_id, event_at desc);

-- Never derive an organization from a user-supplied request header. Policies
-- always check the authenticated auth.uid() against its membership row.
create or replace function public.is_org_member(target_org uuid, allowed_roles public.member_role[] default array['admin','sales','service','viewer']::public.member_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = target_org
      and m.user_id = auth.uid()
      and m.role = any(allowed_roles)
  );
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;

create trigger battery_models_set_updated before update on public.battery_models for each row execute function public.set_updated_at();
create trigger suppliers_set_updated before update on public.suppliers for each row execute function public.set_updated_at();
create trigger customers_set_updated before update on public.customers for each row execute function public.set_updated_at();
create trigger battery_units_set_updated before update on public.battery_units for each row execute function public.set_updated_at();
create trigger sales_set_updated before update on public.sales for each row execute function public.set_updated_at();

-- A sale can only be created for a stock unit within the same organization.
-- The status change happens in the same database transaction as the sale.
create or replace function public.validate_and_mark_sold()
returns trigger language plpgsql security definer set search_path = public as $$
declare unit_org uuid; unit_status public.battery_status;
begin
  select organization_id, status into unit_org, unit_status from public.battery_units where id = new.battery_unit_id for update;
  if unit_org is null or unit_org <> new.organization_id then raise exception 'Akü kaydı bulunamadı veya farklı işletmeye ait'; end if;
  if unit_status <> 'stock' then raise exception 'Yalnızca stokta olan akü satılabilir'; end if;
  if not exists (select 1 from public.customers where id = new.customer_id and organization_id = new.organization_id) then raise exception 'Müşteri farklı işletmeye ait'; end if;
  if new.vehicle_id is not null and not exists (select 1 from public.vehicles where id = new.vehicle_id and customer_id = new.customer_id and organization_id = new.organization_id) then raise exception 'Araç müşteriye veya işletmeye ait değil'; end if;
  update public.battery_units set status = 'sold' where id = new.battery_unit_id;
  return new;
end; $$;
create trigger sales_mark_unit_sold before insert on public.sales for each row execute function public.validate_and_mark_sold();

-- Row-level security: access is isolated by organization and role.
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.battery_models enable row level security;
alter table public.suppliers enable row level security;
alter table public.customers enable row level security;
alter table public.vehicles enable row level security;
alter table public.battery_units enable row level security;
alter table public.sales enable row level security;
alter table public.payments enable row level security;
alter table public.field_services enable row level security;
alter table public.transaction_reversals enable row level security;
alter table public.audit_logs enable row level security;

create policy org_read on public.organizations for select using (public.is_org_member(id));
create policy member_read on public.organization_members for select using (public.is_org_member(organization_id));
create policy member_admin on public.organization_members for all using (public.is_org_member(organization_id, array['admin']::public.member_role[])) with check (public.is_org_member(organization_id, array['admin']::public.member_role[]));

create policy model_read on public.battery_models for select using (public.is_org_member(organization_id));
create policy model_insert on public.battery_models for insert with check (public.is_org_member(organization_id, array['admin','sales']::public.member_role[]));
create policy model_update on public.battery_models for update using (public.is_org_member(organization_id, array['admin','sales']::public.member_role[])) with check (public.is_org_member(organization_id, array['admin','sales']::public.member_role[]));
create policy model_delete_admin on public.battery_models for delete using (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy supplier_read on public.suppliers for select using (public.is_org_member(organization_id));
create policy supplier_write on public.suppliers for all using (public.is_org_member(organization_id, array['admin','sales']::public.member_role[])) with check (public.is_org_member(organization_id, array['admin','sales']::public.member_role[]));
create policy customer_read on public.customers for select using (public.is_org_member(organization_id));
create policy customer_insert on public.customers for insert with check (public.is_org_member(organization_id, array['admin','sales','service']::public.member_role[]));
create policy customer_update on public.customers for update using (public.is_org_member(organization_id, array['admin']::public.member_role[])) with check (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy customer_delete on public.customers for delete using (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy vehicle_read on public.vehicles for select using (public.is_org_member(organization_id));
create policy vehicle_write on public.vehicles for insert with check (public.is_org_member(organization_id, array['admin','sales','service']::public.member_role[]));
create policy vehicle_update on public.vehicles for update using (public.is_org_member(organization_id, array['admin']::public.member_role[])) with check (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy vehicle_delete on public.vehicles for delete using (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy field_service_read on public.field_services for select using (public.is_org_member(organization_id));
create policy field_service_insert on public.field_services for insert with check (public.is_org_member(organization_id, array['admin','sales','service']::public.member_role[]));
create policy field_service_update on public.field_services for update using (public.is_org_member(organization_id, array['admin']::public.member_role[])) with check (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy field_service_delete on public.field_services for delete using (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy transaction_reversals_read on public.transaction_reversals for select using (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy unit_read on public.battery_units for select using (public.is_org_member(organization_id));
create policy unit_insert on public.battery_units for insert with check (public.is_org_member(organization_id, array['admin','sales','service']::public.member_role[]));
create policy unit_update on public.battery_units for update using (public.is_org_member(organization_id, array['admin','sales','service']::public.member_role[])) with check (public.is_org_member(organization_id, array['admin','sales','service']::public.member_role[]));
create policy unit_delete_admin on public.battery_units for delete using (public.is_org_member(organization_id, array['admin']::public.member_role[]));
create policy sales_read on public.sales for select using (public.is_org_member(organization_id));
create policy sales_write on public.sales for insert with check (public.is_org_member(organization_id, array['admin','sales']::public.member_role[]));
create policy payment_read on public.payments for select using (public.is_org_member(organization_id));
create policy payment_write on public.payments for all using (public.is_org_member(organization_id, array['admin','sales']::public.member_role[])) with check (public.is_org_member(organization_id, array['admin','sales']::public.member_role[]));
create policy audit_read on public.audit_logs for select using (public.is_org_member(organization_id, array['admin']::public.member_role[]));

-- Create a Rehber Oto organization and add the initial admin after that user
-- has registered in Supabase Auth. Run this with the actual auth.users UUID:
-- insert into public.organizations (name) values ('Rehber Oto Teknoloji') returning id;
-- insert into public.organization_members (organization_id, user_id, role) values ('<org-uuid>', '<auth-user-uuid>', 'admin');
