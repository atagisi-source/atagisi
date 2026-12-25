-- Applied through the Supabase SQL Editor: per employee module access.
begin;

alter table public.organization_members
  add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.employee_invites
  add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.organization_members
  drop constraint if exists organization_members_permissions_object;
alter table public.organization_members
  add constraint organization_members_permissions_object check (jsonb_typeof(permissions) = 'object');
alter table public.employee_invites
  drop constraint if exists employee_invites_permissions_object;
alter table public.employee_invites
  add constraint employee_invites_permissions_object check (jsonb_typeof(permissions) = 'object');

create or replace function public.rehber_default_permissions(p_role public.member_role)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select case p_role
    when 'admin' then jsonb_build_object(
      'dashboard.view',true,'inventory.view',true,'inventory.manage',true,'quick.view',true,'quick.manage',true,
      'sales.view',true,'sales.manage',true,'customers.view',true,'customers.manage',true,
      'suppliers.view',true,'suppliers.manage',true,'scrap.view',true,'scrap.manage',true,
      'vehicles.view',true,'vehicles.manage',true,'services.view',true,'services.manage',true,
      'products.view',true,'products.manage',true,'workorders.view',true,'workorders.manage',true,
      'appointments.view',true,'appointments.manage',true,'cash.view',true,'cash.manage',true,
      'warranty.view',true,'warranty.manage',true,'reports.view',true,'settings.view',true,'settings.manage',true)
    when 'sales' then jsonb_build_object(
      'dashboard.view',true,'inventory.view',true,'inventory.manage',true,'quick.view',true,'quick.manage',true,
      'sales.view',true,'sales.manage',true,'customers.view',true,'customers.manage',true,
      'suppliers.view',true,'suppliers.manage',true,'scrap.view',true,'scrap.manage',true,
      'vehicles.view',true,'vehicles.manage',true,'services.view',true,'services.manage',true,
      'products.view',true,'products.manage',true,'workorders.view',true,'workorders.manage',true,
      'appointments.view',true,'appointments.manage',true,'cash.view',true,'cash.manage',true,
      'warranty.view',true,'warranty.manage',true,'reports.view',true,'settings.view',true,'settings.manage',true)
    when 'service' then jsonb_build_object(
      'dashboard.view',true,'customers.view',true,'vehicles.view',true,'vehicles.manage',true,
      'services.view',true,'services.manage',true,'products.view',true,'workorders.view',true,
      'workorders.manage',true,'appointments.view',true,'warranty.view',true,'warranty.manage',true,'settings.view',true)
    else jsonb_build_object(
      'dashboard.view',true,'inventory.view',true,'quick.view',true,'sales.view',true,'customers.view',true,
      'suppliers.view',true,'scrap.view',true,'vehicles.view',true,'services.view',true,'products.view',true,
      'workorders.view',true,'appointments.view',true,'cash.view',true,'warranty.view',true,'reports.view',true,'settings.view',true)
  end;
$$;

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
  v_key text;
  v_allowed boolean;
begin
  if p_role='admin' then return v_defaults; end if;
  for v_key in select jsonb_object_keys(v_defaults) loop
    v_allowed := v_defaults->v_key = 'true'::jsonb
      and coalesce((p_overrides->v_key = 'true'::jsonb), v_defaults->v_key = 'true'::jsonb);
    v_result := v_result || jsonb_build_object(v_key, v_allowed);
  end loop;
  -- A module cannot be changed without being visible.
  for v_key in select key from jsonb_object_keys(v_defaults) as permission_keys(key) where right(key, 7) = '.manage' loop
    if v_result->v_key = 'true'::jsonb then
      v_result := v_result || jsonb_build_object(left(v_key, length(v_key)-6) || 'view', true);
    end if;
  end loop;
  -- Keep the minimum linked reference lists available for enabled workflows.
  if v_result->'quick.manage' = 'true'::jsonb then
    if v_defaults->'sales.view'='true'::jsonb then v_result := v_result || jsonb_build_object('sales.view',true); end if;
    if v_defaults->'customers.view'='true'::jsonb then v_result := v_result || jsonb_build_object('customers.view',true); end if;
    if v_defaults->'inventory.view'='true'::jsonb then v_result := v_result || jsonb_build_object('inventory.view',true); end if;
  end if;
  if v_result->'sales.manage' = 'true'::jsonb then if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'inventory.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('inventory.view',true);end if; end if;
  if v_result->'inventory.manage' = 'true'::jsonb and v_defaults->'suppliers.view'='true'::jsonb then v_result := v_result || jsonb_build_object('suppliers.view',true); end if;
  if v_result->'services.manage' = 'true'::jsonb then if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'vehicles.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('vehicles.view',true);end if; end if;
  if v_result->'workorders.manage' = 'true'::jsonb then if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'vehicles.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('vehicles.view',true);end if;if v_defaults->'products.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('products.view',true);end if; end if;
  if v_result->'appointments.manage' = 'true'::jsonb then if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'vehicles.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('vehicles.view',true);end if; end if;
  if v_result->'warranty.manage' = 'true'::jsonb then if v_defaults->'sales.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('sales.view',true);end if;if v_defaults->'customers.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('customers.view',true);end if;if v_defaults->'inventory.view'='true'::jsonb then v_result:=v_result||jsonb_build_object('inventory.view',true);end if; end if;
  return v_result;
end;
$$;

create or replace function public.rehber_permission_view(p_state jsonb, p_permissions jsonb, p_role public.member_role)
returns jsonb
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v_state jsonb := coalesce(p_state, '{}'::jsonb);
begin
  if p_role = 'admin' then return v_state; end if;
  if not coalesce((p_permissions->>'inventory.view')::boolean,false) and not (p_role='service' and coalesce((p_permissions->>'warranty.view')::boolean,false)) then v_state := jsonb_set(v_state,'{models}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{items}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{purchaseInvoices}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'sales.view')::boolean,false) and not coalesce((p_permissions->>'customers.view')::boolean,false) and not (p_role='service' and coalesce((p_permissions->>'warranty.view')::boolean,false)) then v_state := jsonb_set(v_state,'{sales}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{returns}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'customers.view')::boolean,false) then v_state := jsonb_set(v_state,'{customers}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{payments}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'suppliers.view')::boolean,false) then
    v_state := jsonb_set(v_state,'{suppliers}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{supplierPayments}','[]'::jsonb,true);
    v_state := jsonb_set(v_state,'{pendingPurchases}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{purchaseInvoices}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{supplierCredits}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'scrap.view')::boolean,false) then
    v_state := jsonb_set(v_state,'{scrapBatteries}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{scrapDeposits}','[]'::jsonb,true);
    v_state := jsonb_set(v_state,'{scrapMovements}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{scrapPriceLists}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'vehicles.view')::boolean,false) then v_state := jsonb_set(v_state,'{vehicles}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'services.view')::boolean,false) then v_state := jsonb_set(v_state,'{services}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'products.view')::boolean,false) then v_state := jsonb_set(v_state,'{products}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{inventoryMovements}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'workorders.view')::boolean,false) then v_state := jsonb_set(v_state,'{workOrders}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'appointments.view')::boolean,false) then v_state := jsonb_set(v_state,'{appointments}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'cash.view')::boolean,false) then
    v_state := jsonb_set(v_state,'{cashAccounts}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{cashMovements}','[]'::jsonb,true);
    v_state := jsonb_set(v_state,'{expenses}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{fixedAssets}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{expenseCategories}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{assetCategories}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'warranty.view')::boolean,false) then v_state := jsonb_set(v_state,'{warrantyCases}','[]'::jsonb,true); end if;
  if not coalesce((p_permissions->>'reports.view')::boolean,false) then v_state := jsonb_set(v_state,'{audit}','[]'::jsonb,true); v_state := jsonb_set(v_state,'{reversals}','[]'::jsonb,true); end if;
  return v_state;
end;
$$;

create or replace function public.rehber_merge_service_workorders(p_old jsonb, p_new jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case when n.item is null then o.item
      else o.item || jsonb_strip_nulls(jsonb_build_object(
        'stage', case when o.item->>'stage' not in ('completed','cancelled') and n.item->>'stage' in ('received','diagnosis','waiting_approval','waiting_parts','in_progress') then to_jsonb(n.item->>'stage') else null end,
        'updatedAt', case when o.item->>'stage' not in ('completed','cancelled') and n.item->>'stage' in ('received','diagnosis','waiting_approval','waiting_parts','in_progress') then n.item->'updatedAt' else null end
      )) end order by coalesce(o.ordinal,n.ordinal)
  ),'[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) with ordinality o(item,ordinal)
  left join jsonb_array_elements(case when jsonb_typeof(p_new)='array' then p_new else '[]'::jsonb end) with ordinality n(item,ordinal) on o.item->>'id'=n.item->>'id';
$$;

create or replace function public.rehber_merge_audit_append_only(p_old jsonb,p_new jsonb)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce((select jsonb_agg(o.item order by o.ordinal) from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) with ordinality o(item,ordinal)),'[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_set(n.item,'{actor}',to_jsonb(coalesce(auth.jwt()->>'email','Personel')),true) order by n.ordinal)
          from jsonb_array_elements(case when jsonb_typeof(p_new)='array' then p_new else '[]'::jsonb end) with ordinality n(item,ordinal)
          where n.item->>'id' is not null and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) as old_rows(item) where old_rows.item->>'id'=n.item->>'id')),'[]'::jsonb);
$$;

create or replace function public.rehber_preserve_deleted_rows(p_old jsonb,p_new jsonb)
returns jsonb
language sql immutable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(case when n.item is null then o.item else n.item end order by coalesce(n.ordinal,o.ordinal)),'[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) with ordinality o(item,ordinal)
  full join jsonb_array_elements(case when jsonb_typeof(p_new)='array' then p_new else '[]'::jsonb end) with ordinality n(item,ordinal)
    on o.item->>'id'=n.item->>'id';
$$;

drop function if exists public.get_rehber_workspace_state();
create function public.get_rehber_workspace_state()
returns table (organization_id uuid, organization_name text, revision bigint, state jsonb, member_role public.member_role, member_permissions jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_permissions jsonb;
begin
  select m.organization_id,m.role,public.rehber_effective_permissions(m.role,m.permissions) into v_org_id,v_role,v_permissions
  from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null then raise exception using errcode='42501',message='Kullanıcının Rehber Oto kuruluş üyeliği yok.'; end if;
  return query select o.id,o.name,coalesce(s.revision,0),
    public.rehber_permission_view(case when v_role='service' then public.rehber_service_view(coalesce(s.state,'{}'::jsonb)) else coalesce(s.state,'{}'::jsonb) end,v_permissions,v_role),
    v_role,v_permissions
  from public.organizations o left join public.rehber_workspace_state s on s.organization_id=o.id where o.id=v_org_id;
end;
$$;

create or replace function public.save_rehber_workspace_state(p_expected_revision bigint,p_state jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_org_id uuid; v_role public.member_role; v_permissions jsonb; v_revision bigint; v_state jsonb; v_old_state jsonb; v_key text; v_modules text[]; v_module text; v_allowed boolean;
  v_key_modules jsonb := jsonb_build_object(
    'models','inventory','items','inventory,quick,sales','purchaseInvoices','inventory','pendingPurchases','inventory,suppliers',
    'sales','sales,quick','returns','sales,quick','payments','sales,quick,cash','customers','customers',
    'suppliers','suppliers,inventory','supplierPayments','suppliers,cash','supplierCredits','suppliers,scrap','vehicles','vehicles',
    'services','services','products','products','inventoryMovements','products,workorders','workOrders','workorders','appointments','appointments',
    'warrantyCases','warranty','scrapBatteries','scrap','scrapDeposits','scrap','scrapMovements','scrap','scrapPriceLists','scrap',
    'cashAccounts','cash','cashMovements','cash','expenses','cash','fixedAssets','cash','expenseCategories','cash','assetCategories','cash');
begin
  select m.organization_id,m.role,public.rehber_effective_permissions(m.role,m.permissions) into v_org_id,v_role,v_permissions
  from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null then raise exception using errcode='42501',message='Kullanıcının Rehber Oto kuruluş üyeliği yok.'; end if;
  if p_state is null or jsonb_typeof(p_state)<>'object' then raise exception using errcode='22023',message='Uygulama kaydı geçerli JSON nesnesi olmalı.'; end if;
  if not exists(select 1 from jsonb_each(v_permissions) e where right(e.key,7)='.manage' and e.value='true'::jsonb) then raise exception using errcode='42501',message='Bu hesapta kayıt değiştirme yetkisi yok.'; end if;
  insert into public.rehber_workspace_state(organization_id,state,revision,updated_by) values(v_org_id,'{}'::jsonb,0,auth.uid()) on conflict(organization_id) do nothing;
  select s.revision,s.state into v_revision,v_old_state from public.rehber_workspace_state s where s.organization_id=v_org_id for update;
  if v_revision<>p_expected_revision then raise exception using errcode='40001',message='workspace_conflict: Bulut verisi başka bir kullanıcı tarafından güncellendi.'; end if;
  v_state:=p_state;
  for v_key in select jsonb_object_keys(v_key_modules) loop
    v_modules:=string_to_array(v_key_modules->>v_key,','); v_allowed:=false;
    foreach v_module in array v_modules loop if v_permissions->(v_module||'.manage')='true'::jsonb then v_allowed:=true; end if; end loop;
    if not v_allowed or (v_role<>'admin' and v_key in ('expenseCategories','assetCategories')) then
      v_state:=jsonb_set(v_state,array[v_key],coalesce(v_old_state->v_key,'[]'::jsonb),true);
    elsif v_role<>'admin' then
      v_state:=jsonb_set(v_state,array[v_key],public.rehber_preserve_deleted_rows(v_old_state->v_key,p_state->v_key),true);
    end if;
  end loop;
  if v_role<>'admin' then
    v_state:=jsonb_set(v_state,'{audit}',public.rehber_merge_audit_append_only(v_old_state->'audit',p_state->'audit'),true);
    v_state:=jsonb_set(v_state,'{reversals}',coalesce(v_old_state->'reversals','[]'::jsonb),true);
  end if;
  if v_role='service' then
    if v_permissions->'vehicles.manage'='true' then v_state:=jsonb_set(v_state,'{vehicles}',public.rehber_merge_service_array(v_state->'vehicles',p_state->'vehicles',array['id','customerId','plate','brand','model','year','vin','note']),true); end if;
    if v_permissions->'services.manage'='true' then v_state:=jsonb_set(v_state,'{services}',public.rehber_merge_service_array(v_state->'services',p_state->'services',array['id','customerId','vehicleId','date','location','stage','assignee','distanceKm','estimatedArrival','mapUrl','note','billingMode','stageHistory','operationType','billingDueDate','createdAt']),true); end if;
    if v_permissions->'warranty.manage'='true' then v_state:=jsonb_set(v_state,'{warrantyCases}',public.rehber_merge_service_array(v_state->'warrantyCases',p_state->'warrantyCases',array['id','itemId','date','status','complaint','test','supplierAction','result']),true); end if;
    if v_permissions->'workorders.manage'='true' then v_state:=jsonb_set(v_state,'{workOrders}',public.rehber_merge_service_workorders(v_state->'workOrders',p_state->'workOrders'),true); end if;
  end if;
  update public.rehber_workspace_state s set state=v_state,revision=s.revision+1,updated_at=pg_catalog.now(),updated_by=auth.uid() where s.organization_id=v_org_id returning s.revision into v_revision;
  return v_revision;
end;
$$;

drop function if exists public.list_rehber_employees();
create function public.list_rehber_employees()
returns table(record_type text,id uuid,user_id uuid,display_name text,email text,employee_role public.member_role,created_at timestamptz,expires_at timestamptz,permissions jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role;
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Personel listesini yalnız yönetici görebilir.'; end if;
  return query
    select 'active'::text,m.user_id,m.user_id,coalesce(nullif(m.display_name,''),u.email)::text,u.email::text,m.role,m.created_at,null::timestamptz,public.rehber_effective_permissions(m.role,m.permissions)
    from public.organization_members m join auth.users u on u.id=m.user_id where m.organization_id=v_org_id
    union all
    select 'pending'::text,i.id,null::uuid,i.display_name::text,i.email::text,i.role,i.created_at,i.expires_at,public.rehber_effective_permissions(i.role,i.permissions)
    from public.employee_invites i where i.organization_id=v_org_id and i.accepted_at is null and i.revoked_at is null and i.expires_at>pg_catalog.now()
    order by 1,4;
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
  if not found or v_invite.revoked_at is not null or v_invite.accepted_at is not null or v_invite.expires_at<=pg_catalog.now() then raise exception using errcode='22023',message='Davet kodu geçersiz, süresi dolmuş veya kullanılmış.'; end if;
  if v_email='' or v_email<>pg_catalog.lower(v_invite.email) then raise exception using errcode='42501',message='Davet, farklı bir e-posta adresi için oluşturulmuş.'; end if;
  insert into public.organization_members(organization_id,user_id,role,display_name,permissions) values(v_invite.organization_id,auth.uid(),v_invite.role,v_invite.display_name,v_invite.permissions) on conflict(organization_id,user_id) do nothing;
  update public.employee_invites i set accepted_at=pg_catalog.now(),accepted_user_id=auth.uid() where i.id=v_invite.id;
  return query select o.id,o.name,v_invite.role,v_invite.display_name from public.organizations o where o.id=v_invite.organization_id;
end;
$$;

create or replace function public.update_rehber_employee_role(p_user_id uuid,p_role public.member_role)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_old_role public.member_role; v_old_overrides jsonb; v_old_permissions jsonb; v_new_permissions jsonb:='{}'::jsonb; v_defaults jsonb; v_key text;
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Rolü yalnız yönetici değiştirebilir.'; end if;
  if p_user_id=auth.uid() then raise exception using errcode='22023',message='Kendi rolünüzü bu ekrandan değiştiremezsiniz.'; end if;
  perform o.id from public.organizations o where o.id=v_org_id for update;
  select m.role,m.permissions into v_old_role,v_old_overrides from public.organization_members m where m.organization_id=v_org_id and m.user_id=p_user_id for update;
  if not found then raise exception using errcode='P0002',message='Personel bulunamadı.'; end if;
  if v_old_role='admin' and p_role<>'admin' and (select count(*) from public.organization_members m where m.organization_id=v_org_id and m.role='admin')<=1 then raise exception using errcode='22023',message='Kuruluşta en az bir yönetici kalmalıdır.'; end if;
  v_old_permissions:=public.rehber_effective_permissions(v_old_role,v_old_overrides); v_defaults:=public.rehber_default_permissions(p_role);
  for v_key in select jsonb_object_keys(v_defaults) loop v_new_permissions:=v_new_permissions||jsonb_build_object(v_key,v_defaults->v_key='true'::jsonb and v_old_permissions->v_key='true'::jsonb); end loop;
  update public.organization_members m set role=p_role,permissions=public.rehber_effective_permissions(p_role,v_new_permissions) where m.organization_id=v_org_id and m.user_id=p_user_id;
end;
$$;

create or replace function public.update_rehber_employee_permissions(p_user_id uuid,p_permissions jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_target_role public.member_role; v_key text;
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Personel yetkilerini yalnız yönetici değiştirebilir.'; end if;
  if p_user_id=auth.uid() then raise exception using errcode='22023',message='Kendi yönetici yetkilerinizi bu ekrandan değiştiremezsiniz.'; end if;
  select m.role into v_target_role from public.organization_members m where m.organization_id=v_org_id and m.user_id=p_user_id for update;
  if not found then raise exception using errcode='P0002',message='Personel bulunamadı.'; end if;
  if v_target_role='admin' then raise exception using errcode='22023',message='Yönetici hesabında tüm izinler açıktır.'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception using errcode='22023',message='İzinler geçerli JSON nesnesi olmalı.'; end if;
  for v_key in select jsonb_object_keys(p_permissions) loop if not ((public.rehber_default_permissions(v_target_role)) ? v_key) or jsonb_typeof(p_permissions->v_key)<>'boolean' then raise exception using errcode='22023',message='Bilinmeyen veya geçersiz personel izni.'; end if; end loop;
  update public.organization_members m set permissions=public.rehber_effective_permissions(v_target_role,p_permissions) where m.organization_id=v_org_id and m.user_id=p_user_id;
end;
$$;

create or replace function public.update_rehber_invite_permissions(p_invite_id uuid,p_permissions jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_org_id uuid; v_role public.member_role; v_target_role public.member_role; v_updated jsonb; v_key text;
begin
  select m.organization_id,m.role into v_org_id,v_role from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null or v_role<>'admin' then raise exception using errcode='42501',message='Davet izinlerini yalnız yönetici değiştirebilir.'; end if;
  select i.role into v_target_role from public.employee_invites i where i.id=p_invite_id and i.organization_id=v_org_id and i.accepted_at is null and i.revoked_at is null and i.expires_at>pg_catalog.now() for update;
  if not found then raise exception using errcode='P0002',message='Bekleyen davet bulunamadı.'; end if;
  if v_target_role='admin' then raise exception using errcode='22023',message='Yönetici davetinde tüm izinler açıktır.'; end if;
  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then raise exception using errcode='22023',message='İzinler geçerli JSON nesnesi olmalı.'; end if;
  for v_key in select jsonb_object_keys(p_permissions) loop if not ((public.rehber_default_permissions(v_target_role)) ? v_key) or jsonb_typeof(p_permissions->v_key)<>'boolean' then raise exception using errcode='22023',message='Bilinmeyen veya geçersiz personel izni.'; end if; end loop;
  v_updated:=public.rehber_effective_permissions(v_target_role,p_permissions);
  update public.employee_invites i set permissions=v_updated where i.id=p_invite_id and i.organization_id=v_org_id;
end;
$$;

revoke all on function public.rehber_default_permissions(public.member_role) from public,anon,authenticated;
revoke all on function public.rehber_effective_permissions(public.member_role,jsonb) from public,anon,authenticated;
revoke all on function public.rehber_permission_view(jsonb,jsonb,public.member_role) from public,anon,authenticated;
revoke all on function public.rehber_merge_service_workorders(jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.rehber_merge_audit_append_only(jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.rehber_preserve_deleted_rows(jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.get_rehber_workspace_state() from public,anon;
revoke all on function public.save_rehber_workspace_state(bigint,jsonb) from public,anon;
revoke all on function public.list_rehber_employees() from public,anon;
revoke all on function public.accept_rehber_employee_invite(uuid) from public,anon;
revoke all on function public.update_rehber_employee_role(uuid,public.member_role) from public,anon;
revoke all on function public.update_rehber_employee_permissions(uuid,jsonb) from public,anon;
revoke all on function public.update_rehber_invite_permissions(uuid,jsonb) from public,anon;
grant execute on function public.get_rehber_workspace_state() to authenticated;
grant execute on function public.save_rehber_workspace_state(bigint,jsonb) to authenticated;
grant execute on function public.list_rehber_employees() to authenticated;
grant execute on function public.accept_rehber_employee_invite(uuid) to authenticated;
grant execute on function public.update_rehber_employee_role(uuid,public.member_role) to authenticated;
grant execute on function public.update_rehber_employee_permissions(uuid,jsonb) to authenticated;
grant execute on function public.update_rehber_invite_permissions(uuid,jsonb) to authenticated;

commit;
