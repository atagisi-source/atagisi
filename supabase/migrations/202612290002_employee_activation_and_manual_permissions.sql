-- Forward migration: per-person permissions, employee contact cards and
-- one-use activation links. Validate in isolated Supabase staging first.
begin;

alter table public.organization_members
  add column if not exists phone text not null default '';
alter table public.employee_invites
  add column if not exists phone text not null default '';
alter table public.employee_invites drop constraint if exists employee_invites_role_check;
alter table public.employee_invites add constraint employee_invites_role_check check (role in ('admin','sales','service','viewer','custom'));

create or replace function public.rehber_effective_permissions(p_role public.member_role, p_overrides jsonb)
returns jsonb
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v_defaults jsonb := public.rehber_default_permissions(p_role);
  v_result jsonb := '{}'::jsonb;
  v_keys text[] := array[
    'dashboard.view','inventory.view','inventory.manage','inventory.create',
    'inventory.edit','inventory.delete','inventory.undo','quick.view',
    'quick.manage','quick.create','sales.view','sales.manage',
    'sales.create','sales.edit','sales.undo','customers.view',
    'customers.manage','customers.create','customers.edit','customers.delete',
    'suppliers.view','suppliers.manage','suppliers.create','suppliers.edit',
    'suppliers.delete','suppliers.undo','scrap.view','scrap.manage',
    'scrap.create','scrap.edit','scrap.undo','vehicles.view',
    'vehicles.manage','vehicles.create','vehicles.edit','vehicles.delete',
    'services.view','services.manage','services.create','services.edit','services.undo',
    'services.delete','products.view','products.manage','products.create',
    'products.edit','products.delete','workorders.view','workorders.manage',
    'workorders.create','workorders.edit','workorders.undo','appointments.view',
    'appointments.manage','appointments.create','appointments.edit','appointments.delete',
    'cash.view','cash.manage','cash.create','cash.edit',
    'cash.delete','cash.undo','warranty.view','warranty.manage',
    'warranty.create','warranty.edit','warranty.undo','reports.view','reports.manage','reports.create','reports.edit',
    'settings.view','settings.manage'
  ];
  v_key text; v_module text;
  v_manual boolean := coalesce(p_overrides->'__manualPermissions'='true'::jsonb, false);
begin
  if p_role='admin' then return v_defaults; end if;
  if v_manual then
    foreach v_key in array v_keys loop
      v_result:=v_result||jsonb_build_object(v_key,coalesce(p_overrides->v_key='true'::jsonb,false));
    end loop;
    -- A manage permission always includes viewing that area.
    foreach v_key in array v_keys loop
      if v_key ~ '\.(create|edit|delete|undo)$' and not (p_overrides ? v_key) then
        v_module:=pg_catalog.split_part(v_key,'.',1);
        v_result:=v_result||jsonb_build_object(v_key,coalesce(p_overrides->(v_module||'.manage')='true'::jsonb,false));
      end if;
      if right(v_key,7)='.manage' then
        v_module:=left(v_key,length(v_key)-7);
        if p_overrides ? (v_module||'.create') or p_overrides ? (v_module||'.edit') or p_overrides ? (v_module||'.delete') or p_overrides ? (v_module||'.undo') then
          v_result:=v_result||jsonb_build_object(v_key,
            coalesce(v_result->(v_module||'.create')='true'::jsonb,false)
            or coalesce(v_result->(v_module||'.edit')='true'::jsonb,false)
            or coalesce(v_result->(v_module||'.delete')='true'::jsonb,false)
            or coalesce(v_result->(v_module||'.undo')='true'::jsonb,false));
        end if;
      end if;
      if right(v_key,7)='.manage' and v_result->v_key='true'::jsonb then
        v_result:=v_result||jsonb_build_object(left(v_key,length(v_key)-6)||'view',true);
      end if;
    end loop;
    if v_result->'quick.manage'='true'::jsonb then v_result:=v_result||jsonb_build_object('sales.view',true,'customers.view',true,'inventory.view',true); end if;
    if v_result->'sales.manage'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true,'inventory.view',true); end if;
    if v_result->'inventory.manage'='true'::jsonb then v_result:=v_result||jsonb_build_object('suppliers.view',true); end if;
    if v_result->'services.manage'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true,'vehicles.view',true); end if;
    if v_result->'workorders.manage'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true,'vehicles.view',true,'products.view',true); end if;
    if v_result->'appointments.manage'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true,'vehicles.view',true); end if;
    if v_result->'warranty.manage'='true'::jsonb then v_result:=v_result||jsonb_build_object('sales.view',true,'customers.view',true,'inventory.view',true); end if;
    return v_result||jsonb_build_object('__manualPermissions',true);
  end if;
  -- Existing role-based accounts retain their established effective access.
  for v_key in select jsonb_object_keys(v_defaults) loop
    v_result:=v_result||jsonb_build_object(v_key,v_defaults->v_key='true'::jsonb and coalesce(p_overrides->v_key='true'::jsonb,v_defaults->v_key='true'::jsonb));
  end loop;
  foreach v_key in array v_keys loop
    if v_key ~ '\.(create|edit|delete|undo)$' then
      v_module:=pg_catalog.split_part(v_key,'.',1);
      v_result:=v_result||jsonb_build_object(v_key,coalesce(v_result->(v_module||'.manage')='true'::jsonb,false));
    end if;
    if right(v_key,7)='.manage' and v_result->v_key='true'::jsonb then
      v_result:=v_result||jsonb_build_object(left(v_key,length(v_key)-6)||'view',true);
    end if;
  end loop;
  if v_result->'quick.manage'='true'::jsonb then
    if v_defaults->'sales.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('sales.view',true); end if;
    if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true); end if;
    if v_defaults->'inventory.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('inventory.view',true); end if;
  end if;
  if v_result->'sales.manage'='true'::jsonb then if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'inventory.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('inventory.view',true);end if; end if;
  if v_result->'inventory.manage'='true'::jsonb and v_defaults->'suppliers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('suppliers.view',true); end if;
  if v_result->'services.manage'='true'::jsonb then if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'vehicles.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('vehicles.view',true);end if; end if;
  if v_result->'workorders.manage'='true'::jsonb then if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'vehicles.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('vehicles.view',true);end if;if v_defaults->'products.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('products.view',true);end if; end if;
  if v_result->'appointments.manage'='true'::jsonb then if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'vehicles.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('vehicles.view',true);end if; end if;
  if v_result->'warranty.manage'='true'::jsonb then if v_defaults->'sales.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('sales.view',true);end if;if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'inventory.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('inventory.view',true);end if; end if;
  return v_result;
end;
$$;

drop function if exists public.list_rehber_employees();
create function public.list_rehber_employees()
returns table(record_type text,id uuid,user_id uuid,display_name text,email text,phone text,employee_role public.member_role,created_at timestamptz,expires_at timestamptz,permissions jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role;
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Personel listesini yalnız yönetici görebilir.'; end if;
  return query
    select 'active'::text,m.user_id,m.user_id,coalesce(nullif(m.display_name,''),u.email)::text,u.email::text,m.phone::text,m.role,m.created_at,null::timestamptz,public.rehber_effective_permissions(m.role,m.permissions)
    from public.organization_members m join auth.users u on u.id=m.user_id where m.organization_id=v_org_id
    union all
    select 'pending'::text,i.id,null::uuid,i.display_name::text,i.email::text,i.phone::text,i.role,i.created_at,i.expires_at,public.rehber_effective_permissions(i.role,i.permissions)
    from public.employee_invites i where i.organization_id=v_org_id and i.accepted_at is null and i.revoked_at is null and i.expires_at>pg_catalog.now()
    order by 1,4;
end;
$$;

create or replace function public.create_rehber_employee_invite(
  p_display_name text,p_email text,p_phone text,p_role public.member_role,p_permissions jsonb
)
returns table(invite_id uuid,invite_code text,expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_org_id uuid; v_role public.member_role; v_id uuid; v_code uuid; v_expires timestamptz;
  v_email text:=pg_catalog.lower(pg_catalog.btrim(p_email)); v_key text;
  v_keys text[]:=array['dashboard.view','inventory.view','inventory.manage','inventory.create','inventory.edit','inventory.delete','inventory.undo','quick.view','quick.manage','quick.create','sales.view','sales.manage','sales.create','sales.edit','sales.undo','customers.view','customers.manage','customers.create','customers.edit','customers.delete','suppliers.view','suppliers.manage','suppliers.create','suppliers.edit','suppliers.delete','suppliers.undo','scrap.view','scrap.manage','scrap.create','scrap.edit','scrap.undo','vehicles.view','vehicles.manage','vehicles.create','vehicles.edit','vehicles.delete','services.view','services.manage','services.create','services.edit','services.undo','services.delete','products.view','products.manage','products.create','products.edit','products.delete','workorders.view','workorders.manage','workorders.create','workorders.edit','workorders.undo','appointments.view','appointments.manage','appointments.create','appointments.edit','appointments.delete','cash.view','cash.manage','cash.create','cash.edit','cash.delete','cash.undo','warranty.view','warranty.manage','warranty.create','warranty.edit','warranty.undo','reports.view','reports.manage','reports.create','reports.edit','settings.view','settings.manage'];
  v_permissions jsonb;
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Personel davetini yalnız yönetici oluşturabilir.'; end if;
  if pg_catalog.btrim(coalesce(p_display_name,''))='' or v_email='' or pg_catalog.strpos(v_email,'@')<2 then raise exception using errcode='22023',message='Ad soyad ve geçerli e-posta adresi gerekli.'; end if;
  if pg_catalog.length(pg_catalog.btrim(coalesce(p_phone,'')))>40 then raise exception using errcode='22023',message='Telefon numarası çok uzun.'; end if;
  if exists(select 1 from public.organization_members m join auth.users u on u.id=m.user_id where m.organization_id=v_org_id and pg_catalog.lower(u.email)=v_email) then raise exception using errcode='23505',message='Bu e-posta kuruluşta zaten personel olarak kayıtlı.'; end if;
  if p_role is distinct from 'custom'::public.member_role then raise exception using errcode='22023',message='Yeni personel hesabı tek tek izinlerle oluşturulmalı.'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception using errcode='22023',message='Personel izinleri geçerli bir nesne olmalı.'; end if;
  for v_key in select jsonb_object_keys(p_permissions) loop
    if v_key<>'__manualPermissions' and (not (v_key=any(v_keys)) or jsonb_typeof(p_permissions->v_key)<>'boolean') then raise exception using errcode='22023',message='Bilinmeyen veya geçersiz personel izni.'; end if;
  end loop;
  if p_permissions ? '__manualPermissions' and (p_permissions->'__manualPermissions')<>'true'::jsonb then raise exception using errcode='22023',message='Manuel yetki işareti geçersiz.'; end if;
  v_permissions:=p_permissions||jsonb_build_object('__manualPermissions',true);
  update public.employee_invites i set revoked_at=pg_catalog.now() where i.organization_id=v_org_id and pg_catalog.lower(i.email)=v_email and i.accepted_at is null and i.revoked_at is null;
  insert into public.employee_invites(organization_id,display_name,email,phone,role,permissions,created_by)
    values(v_org_id,pg_catalog.btrim(p_display_name),v_email,pg_catalog.btrim(coalesce(p_phone,'')),p_role,v_permissions,auth.uid())
    returning id,employee_invites.invite_code,employee_invites.expires_at into v_id,v_code,v_expires;
  return query select v_id,v_code::text,v_expires;
end;
$$;

create or replace function public.accept_rehber_employee_invite(p_code uuid)
returns table(organization_id uuid,organization_name text,employee_role public.member_role,display_name text)
language plpgsql security definer set search_path = ''
as $$
declare v_invite public.employee_invites%rowtype; v_email text:=pg_catalog.lower(coalesce(auth.jwt()->>'email',''));
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Önce personel hesabında oturum açın.'; end if;
  if not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null) then raise exception using errcode='42501',message='Personel davetini etkinleştirmek için e-posta adresinizi doğrulayın.'; end if;
  select i.* into v_invite from public.employee_invites i where i.invite_code=p_code for update;
  if not found or v_invite.revoked_at is not null or v_invite.accepted_at is not null or v_invite.expires_at<=pg_catalog.now() then raise exception using errcode='22023',message='Davet bağlantısı geçersiz, süresi dolmuş veya kullanılmış.'; end if;
  if v_email='' or v_email<>pg_catalog.lower(v_invite.email) then raise exception using errcode='42501',message='Davet farklı bir e-posta adresi için oluşturulmuş.'; end if;
  insert into public.organization_members(organization_id,user_id,role,display_name,phone,permissions)
    values(v_invite.organization_id,auth.uid(),v_invite.role,v_invite.display_name,v_invite.phone,v_invite.permissions)
    on conflict(organization_id,user_id) do nothing;
  update public.employee_invites i set accepted_at=pg_catalog.now(),accepted_user_id=auth.uid() where i.id=v_invite.id;
  return query select o.id,o.name,v_invite.role,v_invite.display_name from public.organizations o where o.id=v_invite.organization_id;
end;
$$;

create or replace function public.update_rehber_employee_permissions(p_user_id uuid,p_permissions jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_target_role public.member_role; v_key text;
  v_keys text[]:=array['dashboard.view','inventory.view','inventory.manage','inventory.create','inventory.edit','inventory.delete','inventory.undo','quick.view','quick.manage','quick.create','sales.view','sales.manage','sales.create','sales.edit','sales.undo','customers.view','customers.manage','customers.create','customers.edit','customers.delete','suppliers.view','suppliers.manage','suppliers.create','suppliers.edit','suppliers.delete','suppliers.undo','scrap.view','scrap.manage','scrap.create','scrap.edit','scrap.undo','vehicles.view','vehicles.manage','vehicles.create','vehicles.edit','vehicles.delete','services.view','services.manage','services.create','services.edit','services.undo','services.delete','products.view','products.manage','products.create','products.edit','products.delete','workorders.view','workorders.manage','workorders.create','workorders.edit','workorders.undo','appointments.view','appointments.manage','appointments.create','appointments.edit','appointments.delete','cash.view','cash.manage','cash.create','cash.edit','cash.delete','cash.undo','warranty.view','warranty.manage','warranty.create','warranty.edit','warranty.undo','reports.view','reports.manage','reports.create','reports.edit','settings.view','settings.manage'];
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Personel yetkilerini yalnız yönetici değiştirebilir.'; end if;
  if p_user_id=auth.uid() then raise exception using errcode='22023',message='Kendi yönetici yetkilerinizi bu ekrandan değiştiremezsiniz.'; end if;
  select m.role into v_target_role from public.organization_members m where m.organization_id=v_org_id and m.user_id=p_user_id for update;
  if not found then raise exception using errcode='P0002',message='Personel bulunamadı.'; end if;
  if v_target_role='admin' then raise exception using errcode='22023',message='Yönetici hesabında tüm izinler açıktır.'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception using errcode='22023',message='İzinler geçerli JSON nesnesi olmalı.'; end if;
  for v_key in select jsonb_object_keys(p_permissions) loop if v_key<>'__manualPermissions' and (not (v_key=any(v_keys)) or jsonb_typeof(p_permissions->v_key)<>'boolean') then raise exception using errcode='22023',message='Bilinmeyen veya geçersiz personel izni.'; end if; end loop;
  if p_permissions ? '__manualPermissions' and (p_permissions->'__manualPermissions')<>'true'::jsonb then raise exception using errcode='22023',message='Manuel yetki işareti geçersiz.'; end if;
  update public.organization_members m set role='custom',permissions=p_permissions||jsonb_build_object('__manualPermissions',true) where m.organization_id=v_org_id and m.user_id=p_user_id;
end;
$$;

create or replace function public.update_rehber_invite_permissions(p_invite_id uuid,p_permissions jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_target_role public.member_role; v_key text;
  v_keys text[]:=array['dashboard.view','inventory.view','inventory.manage','inventory.create','inventory.edit','inventory.delete','inventory.undo','quick.view','quick.manage','quick.create','sales.view','sales.manage','sales.create','sales.edit','sales.undo','customers.view','customers.manage','customers.create','customers.edit','customers.delete','suppliers.view','suppliers.manage','suppliers.create','suppliers.edit','suppliers.delete','suppliers.undo','scrap.view','scrap.manage','scrap.create','scrap.edit','scrap.undo','vehicles.view','vehicles.manage','vehicles.create','vehicles.edit','vehicles.delete','services.view','services.manage','services.create','services.edit','services.undo','services.delete','products.view','products.manage','products.create','products.edit','products.delete','workorders.view','workorders.manage','workorders.create','workorders.edit','workorders.undo','appointments.view','appointments.manage','appointments.create','appointments.edit','appointments.delete','cash.view','cash.manage','cash.create','cash.edit','cash.delete','cash.undo','warranty.view','warranty.manage','warranty.create','warranty.edit','warranty.undo','reports.view','reports.manage','reports.create','reports.edit','settings.view','settings.manage'];
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Davet izinlerini yalnız yönetici değiştirebilir.'; end if;
  select i.role into v_target_role from public.employee_invites i where i.id=p_invite_id and i.organization_id=v_org_id and i.accepted_at is null and i.revoked_at is null and i.expires_at>pg_catalog.now() for update;
  if not found then raise exception using errcode='P0002',message='Bekleyen davet bulunamadı.'; end if;
  if v_target_role='admin' then raise exception using errcode='22023',message='Yönetici davetinde tüm izinler açıktır.'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception using errcode='22023',message='İzinler geçerli JSON nesnesi olmalı.'; end if;
  for v_key in select jsonb_object_keys(p_permissions) loop if v_key<>'__manualPermissions' and (not (v_key=any(v_keys)) or jsonb_typeof(p_permissions->v_key)<>'boolean') then raise exception using errcode='22023',message='Bilinmeyen veya geçersiz personel izni.'; end if; end loop;
  if p_permissions ? '__manualPermissions' and (p_permissions->'__manualPermissions')<>'true'::jsonb then raise exception using errcode='22023',message='Manuel yetki işareti geçersiz.'; end if;
  update public.employee_invites i set role='custom',permissions=p_permissions||jsonb_build_object('__manualPermissions',true) where i.id=p_invite_id and i.organization_id=v_org_id;
end;
$$;

create or replace function public.update_rehber_employee_profile(p_user_id uuid,p_display_name text,p_phone text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role;
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Personel iletişim bilgilerini yalnız yönetici değiştirebilir.'; end if;
  if p_user_id=auth.uid() then raise exception using errcode='22023',message='Yönetici iletişim bilgisi bu ekrandan değiştirilemez.'; end if;
  if pg_catalog.btrim(coalesce(p_display_name,''))='' or pg_catalog.length(pg_catalog.btrim(coalesce(p_phone,'')))>40 then raise exception using errcode='22023',message='Personel adı veya telefonu geçersiz.'; end if;
  update public.organization_members m set display_name=pg_catalog.btrim(p_display_name),phone=pg_catalog.btrim(coalesce(p_phone,'')) where m.organization_id=v_org_id and m.user_id=p_user_id;
  if not found then raise exception using errcode='P0002',message='Personel bulunamadı.'; end if;
end;
$$;

create or replace function public.list_rehber_appointment_staff()
returns table(user_id uuid,display_name text,phone text)
language plpgsql stable security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_permissions jsonb;
begin
  select m.organization_id,m.role,public.rehber_effective_permissions(m.role,m.permissions) into v_org_id,v_role,v_permissions
  from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or not coalesce((v_permissions->>'appointments.manage')::boolean,false) then raise exception using errcode='42501',message='Randevu personel listesini görme yetkiniz yok.'; end if;
  return query select m.user_id,coalesce(nullif(m.display_name,''),u.email)::text,m.phone::text
    from public.organization_members m join auth.users u on u.id=m.user_id
    where m.organization_id=v_org_id order by coalesce(nullif(m.display_name,''),u.email);
end;
$$;

revoke all on function public.rehber_effective_permissions(public.member_role,jsonb) from public,anon,authenticated;
revoke all on function public.list_rehber_employees() from public,anon;
revoke all on function public.create_rehber_employee_invite(text,text,text,public.member_role,jsonb) from public,anon;
revoke all on function public.accept_rehber_employee_invite(uuid) from public,anon;
revoke all on function public.update_rehber_employee_permissions(uuid,jsonb) from public,anon;
revoke all on function public.update_rehber_invite_permissions(uuid,jsonb) from public,anon;
revoke all on function public.update_rehber_employee_profile(uuid,text,text) from public,anon;
revoke all on function public.list_rehber_appointment_staff() from public,anon;
grant execute on function public.list_rehber_employees() to authenticated;
grant execute on function public.create_rehber_employee_invite(text,text,text,public.member_role,jsonb) to authenticated;
grant execute on function public.accept_rehber_employee_invite(uuid) to authenticated;
grant execute on function public.update_rehber_employee_permissions(uuid,jsonb) to authenticated;
grant execute on function public.update_rehber_invite_permissions(uuid,jsonb) to authenticated;
grant execute on function public.update_rehber_employee_profile(uuid,text,text) to authenticated;
grant execute on function public.list_rehber_appointment_staff() to authenticated;

commit;
