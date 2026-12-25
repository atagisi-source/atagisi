-- Personel daveti ve rol yönetimi. Supabase projesine 2026-12-24 tarihinde uygulandı.
begin;

alter table public.organization_members
  add column if not exists display_name text not null default '';

create table if not exists public.employee_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  display_name text not null,
  email text not null,
  role public.member_role not null,
  invite_code uuid not null unique default gen_random_uuid(),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_user_id uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  check (role in ('admin', 'sales', 'service', 'viewer'))
);

alter table public.employee_invites enable row level security;
revoke all on table public.employee_invites from public, anon, authenticated;
revoke insert, update, delete on table public.organization_members from public, anon, authenticated;
grant select on table public.organization_members to authenticated;

create or replace function public.rehber_service_view(p_state jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'models', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'brand', x->'brand', 'name', x->'name', 'code', x->'code',
      'capacity', x->'capacity', 'technology', x->'technology', 'voltage', x->'voltage',
      'cca', x->'cca', 'polarity', x->'polarity', 'lengthMm', x->'lengthMm',
      'widthMm', x->'widthMm', 'heightMm', x->'heightMm', 'terminalType', x->'terminalType',
      'warrantyMonths', x->'warrantyMonths', 'reorderLevel', x->'reorderLevel'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'models')='array' then p_state->'models' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'modelId', x->'modelId', 'serial', x->'serial', 'status', x->'status', 'purchaseDate', x->'purchaseDate'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'items')='array' then p_state->'items' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'customers', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'type', x->'type', 'name', x->'name', 'contactPerson', x->'contactPerson',
      'phone', x->'phone', 'email', x->'email', 'address', x->'address', 'district', x->'district',
      'city', x->'city', 'vehiclePlate', x->'vehiclePlate'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'customers')='array' then p_state->'customers' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'vehicles', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'customerId', x->'customerId', 'plate', x->'plate', 'brand', x->'brand',
      'model', x->'model', 'year', x->'year', 'vin', x->'vin'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'vehicles')='array' then p_state->'vehicles' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'customerId', x->'customerId', 'vehicleId', x->'vehicleId', 'date', x->'date',
      'location', x->'location', 'stage', x->'stage', 'assignee', x->'assignee', 'distanceKm', x->'distanceKm',
      'estimatedArrival', x->'estimatedArrival', 'mapUrl', x->'mapUrl', 'note', x->'note',
      'billingMode', x->'billingMode', 'billingDueDate', x->'billingDueDate',
      'stageHistory', x->'stageHistory', 'operationType', x->'operationType'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'services')='array' then p_state->'services' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'warrantyCases', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'itemId', x->'itemId', 'date', x->'date', 'status', x->'status',
      'complaint', x->'complaint', 'test', x->'test', 'supplierAction', x->'supplierAction', 'result', x->'result'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'warrantyCases')='array' then p_state->'warrantyCases' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'itemId', x->'itemId', 'customerId', x->'customerId', 'date', x->'date',
      'warrantyStart', x->'warrantyStart', 'warrantyEnd', x->'warrantyEnd'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'sales')='array' then p_state->'sales' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'returns', coalesce((select jsonb_agg(jsonb_build_object('saleId', x->'saleId'))
      from jsonb_array_elements(case when jsonb_typeof(p_state->'returns')='array' then p_state->'returns' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'suppliers', '[]'::jsonb, 'payments', '[]'::jsonb, 'audit', '[]'::jsonb,
    'supplierPayments', '[]'::jsonb, 'pendingPurchases', '[]'::jsonb, 'purchaseInvoices', '[]'::jsonb,
    'scrapBatteries', '[]'::jsonb, 'scrapDeposits', '[]'::jsonb, 'scrapMovements', '[]'::jsonb,
    'supplierCredits', '[]'::jsonb, 'reversals', '[]'::jsonb
  );
$$;

create or replace function public.rehber_merge_service_array(p_old jsonb, p_new jsonb, p_allowed_keys text[])
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case
      when n.item is null then o.item
      when o.item is null then coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(n.item) e where e.key = any(p_allowed_keys)), '{}'::jsonb)
      else o.item || coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(n.item) e where e.key = any(p_allowed_keys)), '{}'::jsonb)
    end order by coalesce(o.ordinal, n.ordinal)
  ), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) with ordinality o(item, ordinal)
  full join jsonb_array_elements(case when jsonb_typeof(p_new)='array' then p_new else '[]'::jsonb end) with ordinality n(item, ordinal)
    on o.item->>'id' = n.item->>'id';
$$;

create or replace function public.get_rehber_workspace_state()
returns table (
  organization_id uuid,
  organization_name text,
  revision bigint,
  state jsonb,
  member_role public.member_role
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role public.member_role;
begin
  select m.organization_id, m.role into v_org_id, v_role
  from public.organization_members m
  where m.user_id = auth.uid()
  order by m.created_at limit 1;
  if v_org_id is null then
    raise exception using errcode = '42501', message = 'Kullanıcının Rehber Oto kuruluş üyeliği yok.';
  end if;
  return query
    select o.id, o.name, coalesce(s.revision, 0),
      case when v_role = 'service' then public.rehber_service_view(coalesce(s.state, '{}'::jsonb))
           else coalesce(s.state, '{}'::jsonb) end,
      v_role
    from public.organizations o
    left join public.rehber_workspace_state s on s.organization_id = o.id
    where o.id = v_org_id;
end;
$$;

create or replace function public.save_rehber_workspace_state(p_expected_revision bigint, p_state jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role public.member_role;
  v_revision bigint;
  v_state jsonb;
begin
  select m.organization_id, m.role into v_org_id, v_role
  from public.organization_members m
  where m.user_id = auth.uid()
  order by m.created_at limit 1;
  if v_org_id is null then
    raise exception using errcode = '42501', message = 'Kullanıcının Rehber Oto kuruluş üyeliği yok.';
  end if;
  if v_role = 'viewer' then
    raise exception using errcode = '42501', message = 'Görüntüleyici rolü kayıtları değiştiremez.';
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    raise exception using errcode = '22023', message = 'Uygulama kaydı geçerli JSON nesnesi olmalı.';
  end if;

  insert into public.rehber_workspace_state (organization_id, state, revision, updated_by)
  values (v_org_id, '{}'::jsonb, 0, auth.uid()) on conflict (organization_id) do nothing;
  select s.revision, s.state into v_revision, v_state
  from public.rehber_workspace_state s where s.organization_id = v_org_id for update;
  if v_revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'workspace_conflict: Bulut verisi başka bir kullanıcı tarafından güncellendi.';
  end if;

  if v_role = 'service' then
    v_state := jsonb_set(v_state, '{vehicles}', public.rehber_merge_service_array(v_state->'vehicles', p_state->'vehicles', array['id','customerId','plate','brand','model','year','vin','note']), true);
    v_state := jsonb_set(v_state, '{services}', public.rehber_merge_service_array(v_state->'services', p_state->'services', array['id','customerId','vehicleId','date','location','stage','assignee','distanceKm','estimatedArrival','mapUrl','note','billingMode','stageHistory','operationType','billingDueDate','createdAt']), true);
    v_state := jsonb_set(v_state, '{warrantyCases}', public.rehber_merge_service_array(v_state->'warrantyCases', p_state->'warrantyCases', array['id','itemId','date','status','complaint','test','supplierAction','result']), true);
  else
    v_state := p_state;
  end if;
  update public.rehber_workspace_state s
  set state = v_state, revision = s.revision + 1, updated_at = pg_catalog.now(), updated_by = auth.uid()
  where s.organization_id = v_org_id returning s.revision into v_revision;
  return v_revision;
end;
$$;

create or replace function public.list_rehber_employees()
returns table (
  record_type text,
  id uuid,
  user_id uuid,
  display_name text,
  email text,
  employee_role public.member_role,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role public.member_role;
begin
  select m.organization_id, m.role into v_org_id, v_role
  from public.organization_members m where m.user_id = auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role <> 'admin' then
    raise exception using errcode = '42501', message = 'Personel listesini yalnız yönetici görebilir.';
  end if;
  return query
    select 'active'::text, m.user_id, m.user_id,
      coalesce(nullif(m.display_name, ''), u.email), u.email, m.role, m.created_at, null::timestamptz
    from public.organization_members m join auth.users u on u.id = m.user_id
    where m.organization_id = v_org_id
    union all
    select 'pending'::text, i.id, null::uuid, i.display_name, i.email, i.role, i.created_at, i.expires_at
    from public.employee_invites i
    where i.organization_id = v_org_id and i.accepted_at is null and i.revoked_at is null and i.expires_at > pg_catalog.now()
    order by 1, 4;
end;
$$;

create or replace function public.create_rehber_employee_invite(p_display_name text, p_email text, p_role public.member_role)
returns table (invite_id uuid, invite_code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role public.member_role;
  v_id uuid;
  v_code uuid;
  v_expires timestamptz;
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
begin
  select m.organization_id, m.role into v_org_id, v_role
  from public.organization_members m where m.user_id = auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role <> 'admin' then
    raise exception using errcode = '42501', message = 'Personel davetini yalnız yönetici oluşturabilir.';
  end if;
  if pg_catalog.btrim(coalesce(p_display_name, '')) = '' or v_email = '' or pg_catalog.strpos(v_email, '@') < 2 then
    raise exception using errcode = '22023', message = 'Ad soyad ve geçerli e-posta adresi gerekli.';
  end if;
  if exists (select 1 from public.organization_members m join auth.users u on u.id = m.user_id
    where m.organization_id = v_org_id and pg_catalog.lower(u.email) = v_email) then
    raise exception using errcode = '23505', message = 'Bu e-posta kuruluşta zaten personel olarak kayıtlı.';
  end if;
  if p_role is null then raise exception using errcode = '22023', message = 'Rol seçin.'; end if;
  update public.employee_invites i set revoked_at = pg_catalog.now()
  where i.organization_id = v_org_id and pg_catalog.lower(i.email) = v_email
    and i.accepted_at is null and i.revoked_at is null;
  insert into public.employee_invites (organization_id, display_name, email, role, created_by)
  values (v_org_id, pg_catalog.btrim(p_display_name), v_email, p_role, auth.uid())
  returning id, employee_invites.invite_code, employee_invites.expires_at into v_id, v_code, v_expires;
  return query select v_id, v_code::text, v_expires;
end;
$$;

create or replace function public.accept_rehber_employee_invite(p_code uuid)
returns table (organization_id uuid, organization_name text, employee_role public.member_role, display_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.employee_invites%rowtype;
  v_email text := pg_catalog.lower(coalesce(auth.jwt()->>'email', ''));
begin
  if auth.uid() is null then raise exception using errcode = '42501', message = 'Önce personel hesabında oturum açın.'; end if;
  if not exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null) then
    raise exception using errcode = '42501', message = 'Personel davetini etkinleştirmek için e-posta adresinizi doğrulayın.';
  end if;
  select i.* into v_invite from public.employee_invites i
  where i.invite_code = p_code for update;
  if not found or v_invite.revoked_at is not null or v_invite.accepted_at is not null or v_invite.expires_at <= pg_catalog.now() then
    raise exception using errcode = '22023', message = 'Davet kodu geçersiz, süresi dolmuş veya kullanılmış.';
  end if;
  if v_email = '' or v_email <> pg_catalog.lower(v_invite.email) then
    raise exception using errcode = '42501', message = 'Davet, farklı bir e-posta adresi için oluşturulmuş.';
  end if;
  insert into public.organization_members (organization_id, user_id, role, display_name)
  values (v_invite.organization_id, auth.uid(), v_invite.role, v_invite.display_name)
  on conflict (organization_id, user_id) do nothing;
  update public.employee_invites i set accepted_at = pg_catalog.now(), accepted_user_id = auth.uid()
  where i.id = v_invite.id;
  return query select o.id, o.name, v_invite.role, v_invite.display_name
  from public.organizations o where o.id = v_invite.organization_id;
end;
$$;

create or replace function public.update_rehber_employee_role(p_user_id uuid, p_role public.member_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role public.member_role;
  v_old_role public.member_role;
begin
  select m.organization_id, m.role into v_org_id, v_role
  from public.organization_members m where m.user_id = auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role <> 'admin' then raise exception using errcode = '42501', message = 'Rolü yalnız yönetici değiştirebilir.'; end if;
  if p_user_id = auth.uid() then raise exception using errcode = '22023', message = 'Kendi rolünüzü bu ekrandan değiştiremezsiniz.'; end if;
  perform o.id from public.organizations o where o.id = v_org_id for update;
  select m.role into v_old_role from public.organization_members m
  where m.organization_id = v_org_id and m.user_id = p_user_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Personel bulunamadı.'; end if;
  if v_old_role = 'admin' and p_role <> 'admin' and (select count(*) from public.organization_members m where m.organization_id = v_org_id and m.role = 'admin') <= 1 then
    raise exception using errcode = '22023', message = 'Kuruluşta en az bir yönetici kalmalıdır.';
  end if;
  update public.organization_members m set role = p_role where m.organization_id = v_org_id and m.user_id = p_user_id;
end;
$$;

create or replace function public.revoke_rehber_employee_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role;
begin
  select m.organization_id, m.role into v_org_id, v_role from public.organization_members m
  where m.user_id = auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role <> 'admin' then raise exception using errcode = '42501', message = 'Daveti yalnız yönetici iptal edebilir.'; end if;
  update public.employee_invites i set revoked_at = pg_catalog.now()
  where i.id = p_invite_id and i.organization_id = v_org_id and i.accepted_at is null and i.revoked_at is null;
  if not found then raise exception using errcode = 'P0002', message = 'Bekleyen davet bulunamadı.'; end if;
end;
$$;

create or replace function public.remove_rehber_employee(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_target_role public.member_role;
begin
  select m.organization_id, m.role into v_org_id, v_role from public.organization_members m
  where m.user_id = auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role <> 'admin' then raise exception using errcode = '42501', message = 'Personeli yalnız yönetici kaldırabilir.'; end if;
  if p_user_id = auth.uid() then raise exception using errcode = '22023', message = 'Kendi hesabınızı kaldıramazsınız.'; end if;
  perform o.id from public.organizations o where o.id = v_org_id for update;
  select m.role into v_target_role from public.organization_members m
  where m.organization_id = v_org_id and m.user_id = p_user_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Personel bulunamadı.'; end if;
  if v_target_role = 'admin' and (select count(*) from public.organization_members m where m.organization_id = v_org_id and m.role = 'admin') <= 1 then
    raise exception using errcode = '22023', message = 'Son yönetici kaldırılamaz.';
  end if;
  delete from public.organization_members m where m.organization_id = v_org_id and m.user_id = p_user_id;
end;
$$;

revoke all on function public.rehber_service_view(jsonb) from public, anon, authenticated;
revoke all on function public.rehber_merge_service_array(jsonb, jsonb, text[]) from public, anon, authenticated;
revoke all on function public.get_rehber_workspace_state() from public, anon;
revoke all on function public.save_rehber_workspace_state(bigint, jsonb) from public, anon;
revoke all on function public.list_rehber_employees() from public, anon;
revoke all on function public.create_rehber_employee_invite(text, text, public.member_role) from public, anon;
revoke all on function public.accept_rehber_employee_invite(uuid) from public, anon;
revoke all on function public.update_rehber_employee_role(uuid, public.member_role) from public, anon;
revoke all on function public.revoke_rehber_employee_invite(uuid) from public, anon;
revoke all on function public.remove_rehber_employee(uuid) from public, anon;
grant execute on function public.get_rehber_workspace_state() to authenticated;
grant execute on function public.save_rehber_workspace_state(bigint, jsonb) to authenticated;
grant execute on function public.list_rehber_employees() to authenticated;
grant execute on function public.create_rehber_employee_invite(text, text, public.member_role) to authenticated;
grant execute on function public.accept_rehber_employee_invite(uuid) to authenticated;
grant execute on function public.update_rehber_employee_role(uuid, public.member_role) to authenticated;
grant execute on function public.revoke_rehber_employee_invite(uuid) to authenticated;
grant execute on function public.remove_rehber_employee(uuid) to authenticated;

commit;
