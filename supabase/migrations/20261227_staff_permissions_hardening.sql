-- Security follow-up for individual staff permissions.
-- Review and apply in the Supabase SQL Editor only after staging validation.
begin;

create or replace function public.rehber_merge_append_only(p_old jsonb, p_new jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce((select jsonb_agg(o.item order by o.ordinal)
    from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end)
      with ordinality o(item,ordinal)), '[]'::jsonb)
    || coalesce((select jsonb_agg(n.item order by n.ordinal)
      from jsonb_array_elements(case when jsonb_typeof(p_new)='array' then p_new else '[]'::jsonb end)
        with ordinality n(item,ordinal)
      where n.item->>'id' is not null
        and not exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) o(item)
          where o.item->>'id'=n.item->>'id'
        )), '[]'::jsonb);
$$;

create or replace function public.rehber_merge_quick_sales(p_old_sales jsonb,p_new_sales jsonb,p_old_items jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce((select jsonb_agg(o.item order by o.ordinal)
    from jsonb_array_elements(case when jsonb_typeof(p_old_sales)='array' then p_old_sales else '[]'::jsonb end)
      with ordinality o(item,ordinal)), '[]'::jsonb)
    || coalesce((select jsonb_agg(n.item order by n.ordinal)
      from jsonb_array_elements(case when jsonb_typeof(p_new_sales)='array' then p_new_sales else '[]'::jsonb end)
        with ordinality n(item,ordinal)
      where n.item->>'id' is not null
        and not exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_sales)='array' then p_old_sales else '[]'::jsonb end) o(item)
          where o.item->>'id'=n.item->>'id'
        )
        and exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_items)='array' then p_old_items else '[]'::jsonb end) i(item)
          where i.item->>'id'=n.item->>'itemId' and i.item->>'status'='stock'
        )), '[]'::jsonb);
$$;

create or replace function public.rehber_merge_item_sale_status(
  p_old_items jsonb, p_new_items jsonb, p_old_sales jsonb, p_new_sales jsonb,
  p_old_returns jsonb, p_new_returns jsonb
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case
      when n.item is null then o.item
      when o.item->>'status'='stock' and n.item->>'status'='sold'
        and exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_sales)='array' then p_new_sales else '[]'::jsonb end) s(item)
          where s.item->>'itemId'=o.item->>'id'
            and not exists (
              select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_sales)='array' then p_old_sales else '[]'::jsonb end) prior(item)
              where prior.item->>'id'=s.item->>'id'
            )
        ) then jsonb_set(o.item,'{status}','"sold"'::jsonb,true)
      when o.item->>'status'='sold' and n.item->>'status'='returned'
        and exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_returns)='array' then p_new_returns else '[]'::jsonb end) r(item)
          join jsonb_array_elements(case when jsonb_typeof(p_old_sales)='array' then p_old_sales else '[]'::jsonb end) s(item)
            on s.item->>'id'=r.item->>'saleId'
          where s.item->>'itemId'=o.item->>'id'
            and not exists (
              select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_returns)='array' then p_old_returns else '[]'::jsonb end) prior(item)
              where prior.item->>'id'=r.item->>'id'
            )
        ) then jsonb_set(o.item,'{status}','"returned"'::jsonb,true)
      else o.item
    end order by o.ordinal
  ),'[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_old_items)='array' then p_old_items else '[]'::jsonb end)
    with ordinality o(item,ordinal)
  left join jsonb_array_elements(case when jsonb_typeof(p_new_items)='array' then p_new_items else '[]'::jsonb end)
    with ordinality n(item,ordinal) on n.item->>'id'=o.item->>'id';
$$;

create or replace function public.save_rehber_workspace_state(p_expected_revision bigint,p_state jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role public.member_role;
  v_permissions jsonb;
  v_revision bigint;
  v_state jsonb;
  v_old_state jsonb;
  v_key text;
  v_modules text[];
  v_module text;
  v_allowed boolean;
  v_key_modules jsonb := jsonb_build_object(
    'models','inventory','items','inventory,quick,sales','purchaseInvoices','inventory',
    'pendingPurchases','inventory,suppliers','sales','sales,quick','returns','sales',
    'payments','sales,quick,cash','customers','customers','suppliers','suppliers,inventory',
    'supplierPayments','suppliers,cash','supplierCredits','suppliers,scrap','vehicles','vehicles',
    'services','services','products','products','inventoryMovements','products','workOrders','workorders',
    'appointments','appointments','warrantyCases','warranty','scrapBatteries','scrap',
    'scrapDeposits','scrap','scrapMovements','scrap','scrapPriceLists','scrap',
    'cashAccounts','cash','cashMovements','cash','expenses','cash','fixedAssets','cash',
    'partnerAccounts','cash','partnerExpenses','cash','partnerPayments','cash',
    'expenseCategories','cash','assetCategories','cash'
  );
begin
  select m.organization_id,m.role,public.rehber_effective_permissions(m.role,m.permissions)
    into v_org_id,v_role,v_permissions
  from public.organization_members m
  where m.user_id=auth.uid()
  order by m.created_at limit 1;
  if v_org_id is null then
    raise exception using errcode='42501',message='Kullanıcının Rehber Oto kuruluş üyeliği yok.';
  end if;
  if p_state is null or jsonb_typeof(p_state)<>'object' then
    raise exception using errcode='22023',message='Uygulama kaydı geçerli JSON nesnesi olmalı.';
  end if;
  if not exists(select 1 from jsonb_each(v_permissions) e where right(e.key,7)='.manage' and e.value='true'::jsonb) then
    raise exception using errcode='42501',message='Bu hesapta kayıt değiştirme yetkisi yok.';
  end if;

  insert into public.rehber_workspace_state(organization_id,state,revision,updated_by)
    values(v_org_id,'{}'::jsonb,0,auth.uid()) on conflict(organization_id) do nothing;
  select s.revision,s.state into v_revision,v_old_state
    from public.rehber_workspace_state s where s.organization_id=v_org_id for update;
  if v_revision<>p_expected_revision then
    raise exception using errcode='40001',message='workspace_conflict: Bulut verisi başka bir kullanıcı tarafından güncellendi.';
  end if;

  v_state:=p_state;
  for v_key in select jsonb_object_keys(v_key_modules) loop
    v_modules:=string_to_array(v_key_modules->>v_key,',');
    v_allowed:=false;
    foreach v_module in array v_modules loop
      if v_permissions->(v_module||'.manage')='true'::jsonb then v_allowed:=true; end if;
    end loop;

    if not v_allowed or (v_role<>'admin' and v_key in ('expenseCategories','assetCategories')) then
      v_state:=jsonb_set(v_state,array[v_key],coalesce(v_old_state->v_key,'[]'::jsonb),true);
    elsif v_role<>'admin' and v_key='items' and v_permissions->'inventory.manage'<>'true'::jsonb then
      v_state:=jsonb_set(v_state,array[v_key],public.rehber_merge_item_sale_status(
        v_old_state->'items',p_state->'items',v_old_state->'sales',p_state->'sales',
        v_old_state->'returns',p_state->'returns'),true);
    elsif v_role<>'admin' and v_key='sales'
      and v_permissions->'sales.manage'<>'true'::jsonb and v_permissions->'quick.manage'='true'::jsonb then
      v_state:=jsonb_set(v_state,array[v_key],public.rehber_merge_quick_sales(v_old_state->v_key,p_state->v_key,v_old_state->'items'),true);
    elsif v_role<>'admin' and v_key='payments'
      and v_permissions->'sales.manage'<>'true'::jsonb and v_permissions->'cash.manage'<>'true'::jsonb
      and v_permissions->'quick.manage'='true'::jsonb then
      v_state:=jsonb_set(v_state,array[v_key],public.rehber_merge_append_only(v_old_state->v_key,p_state->v_key),true);
    elsif v_role<>'admin' then
      v_state:=jsonb_set(v_state,array[v_key],public.rehber_preserve_deleted_rows(v_old_state->v_key,p_state->v_key),true);
    end if;
  end loop;

  -- Preserve unknown top-level state fields from the database. New fields must
  -- be explicitly mapped to a permission before staff can write them.
  if v_role<>'admin' then
    for v_key in
      select key from (
        select jsonb_object_keys(coalesce(v_old_state,'{}'::jsonb)) as key
        union
        select jsonb_object_keys(p_state) as key
      ) all_keys
      where not (v_key_modules ? key) and key not in ('audit','reversals')
    loop
      if v_old_state ? v_key then v_state:=jsonb_set(v_state,array[v_key],v_old_state->v_key,true);
      else v_state:=v_state-v_key;
      end if;
    end loop;
  end if;

  if v_role<>'admin' then
    v_state:=jsonb_set(v_state,'{audit}',public.rehber_merge_audit_append_only(v_old_state->'audit',p_state->'audit'),true);
    v_state:=jsonb_set(v_state,'{reversals}',coalesce(v_old_state->'reversals','[]'::jsonb),true);
  end if;
  update public.rehber_workspace_state s
    set state=v_state,revision=s.revision+1,updated_at=pg_catalog.now(),updated_by=auth.uid()
    where s.organization_id=v_org_id returning s.revision into v_revision;
  return v_revision;
end;
$$;

revoke all on function public.rehber_merge_append_only(jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.rehber_merge_quick_sales(jsonb,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.rehber_merge_item_sale_status(jsonb,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.save_rehber_workspace_state(bigint,jsonb) from public,anon;
grant execute on function public.save_rehber_workspace_state(bigint,jsonb) to authenticated;
commit;
