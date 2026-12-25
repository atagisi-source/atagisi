-- Draft additive migration for Rehber Oto business modules.
-- This file has not been applied to Supabase.
-- It extends the existing service-role projection without exposing prices,
-- costs, payment records, supplier records, or financial summaries. Service
-- staff can update an open work order's operating stage only; completion and
-- stock/cost posting stay with admin/sales roles.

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
    'products', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'sku', x->'sku', 'name', x->'name', 'category', x->'category', 'kind', x->'kind',
      'unit', x->'unit', 'openingQty', x->'openingQty', 'reorderLevel', x->'reorderLevel',
      'active', x->'active', 'createdAt', x->'createdAt'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'products')='array' then p_state->'products' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'inventoryMovements', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'productId', x->'productId', 'date', x->'date', 'type', x->'type',
      'quantity', x->'quantity', 'sourceType', x->'sourceType', 'sourceId', x->'sourceId', 'note', x->'note'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'inventoryMovements')='array' then p_state->'inventoryMovements' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'workOrders', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'number', x->'number', 'customerId', x->'customerId', 'vehicleId', x->'vehicleId',
      'module', x->'module', 'title', x->'title', 'date', x->'date', 'stage', x->'stage',
      'details', x->'details', 'complaint', x->'complaint', 'diagnosis', x->'diagnosis',
      'lines', coalesce((select jsonb_agg(jsonb_build_object('productId', line->'productId', 'quantity', line->'quantity'))
        from jsonb_array_elements(case when jsonb_typeof(x->'lines')='array' then x->'lines' else '[]'::jsonb end) l(line)), '[]'::jsonb),
      'assignee', x->'assignee', 'note', x->'note', 'createdAt', x->'createdAt',
      'updatedAt', x->'updatedAt', 'completedAt', x->'completedAt'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'workOrders')='array' then p_state->'workOrders' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'appointments', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'customerId', x->'customerId', 'vehicleId', x->'vehicleId', 'startAt', x->'startAt',
      'module', x->'module', 'assignee', x->'assignee', 'status', x->'status', 'note', x->'note',
      'workOrderId', x->'workOrderId', 'createdAt', x->'createdAt', 'updatedAt', x->'updatedAt'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'appointments')='array' then p_state->'appointments' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'suppliers', '[]'::jsonb, 'payments', '[]'::jsonb, 'audit', '[]'::jsonb,
    'supplierPayments', '[]'::jsonb, 'pendingPurchases', '[]'::jsonb, 'purchaseInvoices', '[]'::jsonb,
    'scrapBatteries', '[]'::jsonb, 'scrapDeposits', '[]'::jsonb, 'scrapMovements', '[]'::jsonb,
    'supplierCredits', '[]'::jsonb, 'reversals', '[]'::jsonb
  );
$$;

revoke all on function public.rehber_service_view(jsonb) from public, anon, authenticated;

create or replace function public.rehber_merge_service_workorders(p_old jsonb, p_new jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case
      when n.item is null then o.item
      else o.item || jsonb_strip_nulls(jsonb_build_object(
        'stage', case when o.item->>'stage' not in ('completed','cancelled')
                           and n.item->>'stage' in ('received','diagnosis','waiting_approval','waiting_parts','in_progress')
                      then to_jsonb(n.item->>'stage') else null end,
        'updatedAt', case when o.item->>'stage' not in ('completed','cancelled')
                           and n.item->>'stage' in ('received','diagnosis','waiting_approval','waiting_parts','in_progress')
                      then n.item->'updatedAt' else null end
      ))
    end order by coalesce(o.ordinal, n.ordinal)
  ), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) with ordinality o(item, ordinal)
  left join jsonb_array_elements(case when jsonb_typeof(p_new)='array' then p_new else '[]'::jsonb end) with ordinality n(item, ordinal)
    on o.item->>'id' = n.item->>'id';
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
    v_state := jsonb_set(v_state, '{workOrders}', public.rehber_merge_service_workorders(v_state->'workOrders', p_state->'workOrders'), true);
  else
    v_state := p_state;
  end if;
  update public.rehber_workspace_state s
  set state = v_state, revision = s.revision + 1, updated_at = pg_catalog.now(), updated_by = auth.uid()
  where s.organization_id = v_org_id returning s.revision into v_revision;
  return v_revision;
end;
$$;

revoke all on function public.rehber_merge_service_workorders(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.save_rehber_workspace_state(bigint, jsonb) from public, anon;
grant execute on function public.save_rehber_workspace_state(bigint, jsonb) to authenticated;

