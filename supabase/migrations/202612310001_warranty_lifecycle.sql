-- Local forward-only warranty lifecycle and protection migration.
-- Prepared for isolated staging validation only; NOT applied to production.
BEGIN;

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
      'id', x->'id', 'type', x->'type', 'name', x->'name', 'phone', x->'phone', 'vehiclePlate', x->'vehiclePlate'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'customers')='array' then p_state->'customers' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'vehicles', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'customerId', x->'customerId', 'plate', x->'plate', 'brand', x->'brand',
      'model', x->'model', 'year', x->'year'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'vehicles')='array' then p_state->'vehicles' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'customerId', x->'customerId', 'vehicleId', x->'vehicleId', 'date', x->'date',
      'location', x->'location', 'stage', x->'stage', 'assignee', x->'assignee', 'distanceKm', x->'distanceKm',
      'estimatedArrival', x->'estimatedArrival', 'mapUrl', x->'mapUrl', 'note', x->'note',
      'billingMode', x->'billingMode', 'billingDueDate', x->'billingDueDate',
      'stageHistory', x->'stageHistory', 'operationType', x->'operationType'
    )) from jsonb_array_elements(case when jsonb_typeof(p_state->'services')='array' then p_state->'services' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'warrantyCases', coalesce((select jsonb_agg(jsonb_build_object(
      'id', x->'id', 'caseNumber', x->'caseNumber', 'itemId', x->'itemId', 'itemSerialSnapshot', x->'itemSerialSnapshot',
      'modelSnapshot', x->'modelSnapshot', 'saleId', x->'saleId', 'customerId', x->'customerId', 'vehicleId', x->'vehicleId',
      'date', x->'date', 'acceptedDate', x->'acceptedDate', 'status', x->'status', 'complaint', x->'complaint',
      'scopeSnapshot', x->'scopeSnapshot', 'saleDateSnapshot', x->'saleDateSnapshot', 'invoiceNoSnapshot', x->'invoiceNoSnapshot',
      'warrantyStartSnapshot', x->'warrantyStartSnapshot', 'warrantyEndSnapshot', x->'warrantyEndSnapshot',
      'measurements', x->'measurements', 'testNotes', x->'testNotes', 'documentReference', x->'documentReference',
      'supplierId', x->'supplierId', 'supplierNameSnapshot', x->'supplierNameSnapshot', 'supplierAction', x->'supplierAction',
      'trackingNo', x->'trackingNo', 'shippingMethod', x->'shippingMethod', 'sentAt', x->'sentAt',
      'decisionReason', x->'decisionReason', 'resolution', x->'resolution', 'decisionAt', x->'decisionAt',
      'returnedAt', x->'returnedAt', 'returnNote', x->'returnNote', 'oldItemDisposition', x->'oldItemDisposition',
      'replacementItemId', x->'replacementItemId', 'replacementSerialSnapshot', x->'replacementSerialSnapshot',
      'replacementReservedAt', x->'replacementReservedAt', 'replacementDeliveredAt', x->'replacementDeliveredAt',
      'deliveredAt', x->'deliveredAt', 'closedAt', x->'closedAt', 'cancelledAt', x->'cancelledAt',
      'cancellationReason', x->'cancellationReason', 'reopenReason', x->'reopenReason',
      'manualWarrantyEnd', x->'manualWarrantyEnd', 'manualWarrantyReason', x->'manualWarrantyReason',
      'responsible', x->'responsible', 'createdAt', x->'createdAt', 'updatedAt', x->'updatedAt', 'history', x->'history'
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
    'suppliers', coalesce((select jsonb_agg(jsonb_build_object('id', x->'id', 'name', x->'name'))
      from jsonb_array_elements(case when jsonb_typeof(p_state->'suppliers')='array' then p_state->'suppliers' else '[]'::jsonb end) t(x)), '[]'::jsonb),
    'payments', '[]'::jsonb, 'audit', '[]'::jsonb,
    'supplierPayments', '[]'::jsonb, 'pendingPurchases', '[]'::jsonb, 'purchaseInvoices', '[]'::jsonb,
    'scrapBatteries', '[]'::jsonb, 'scrapDeposits', '[]'::jsonb, 'scrapMovements', '[]'::jsonb,
    'supplierCredits', '[]'::jsonb, 'reversals', '[]'::jsonb
  );
$$;

create or replace function public.rehber_permission_view(p_state jsonb, p_permissions jsonb, p_role public.member_role)
returns jsonb
language plpgsql immutable security definer set search_path = ''
as $$
declare
  v_state jsonb := coalesce(p_state, '{}'::jsonb);
  v_key text;
  v_known_fields text[] := array[
    'models','suppliers','customers','items','sales','payments','audit','vehicles','services','returns','warrantyCases',
    'supplierPayments','pendingPurchases','purchaseInvoices','scrapBatteries','scrapDeposits','scrapMovements','supplierCredits',
    'scrapPriceLists','reversals','products','inventoryMovements','workOrders','appointments','marketReports','cashAccounts',
    'cashMovements','expenses','fixedAssets','partnerAccounts','partnerExpenses','partnerPayments','expenseCategories','assetCategories'
  ];
begin
  if p_role = 'admin' then return v_state; end if;
  if not coalesce((p_permissions->>'inventory.view')::boolean,false) and not (p_role='service' and coalesce((p_permissions->>'warranty.view')::boolean,false)) then
    v_state:=jsonb_set(v_state,'{models}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{items}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{purchaseInvoices}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'sales.view')::boolean,false) and not coalesce((p_permissions->>'customers.view')::boolean,false) and not (p_role='service' and coalesce((p_permissions->>'warranty.view')::boolean,false)) then
    v_state:=jsonb_set(v_state,'{sales}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{returns}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'customers.view')::boolean,false) then
    if not (p_role='service' and coalesce((p_permissions->>'warranty.view')::boolean,false)) then v_state:=jsonb_set(v_state,'{customers}','[]'::jsonb,true);end if;
    v_state:=jsonb_set(v_state,'{payments}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'suppliers.view')::boolean,false) then
    if p_role='service' and coalesce((p_permissions->>'warranty.view')::boolean,false) then
      -- service_view has already reduced these to supplier id/name only.
      v_state:=jsonb_set(v_state,'{suppliers}',coalesce(v_state->'suppliers','[]'::jsonb),true);
    else
      v_state:=jsonb_set(v_state,'{suppliers}','[]'::jsonb,true);
    end if;
    v_state:=jsonb_set(v_state,'{supplierPayments}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{pendingPurchases}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{purchaseInvoices}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{supplierCredits}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'scrap.view')::boolean,false) then
    v_state:=jsonb_set(v_state,'{scrapBatteries}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{scrapDeposits}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{scrapMovements}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{scrapPriceLists}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'vehicles.view')::boolean,false) and not (p_role='service' and coalesce((p_permissions->>'warranty.view')::boolean,false)) then v_state:=jsonb_set(v_state,'{vehicles}','[]'::jsonb,true);end if;
  if not coalesce((p_permissions->>'services.view')::boolean,false) then v_state:=jsonb_set(v_state,'{services}','[]'::jsonb,true);end if;
  if not coalesce((p_permissions->>'products.view')::boolean,false) then v_state:=jsonb_set(v_state,'{products}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{inventoryMovements}','[]'::jsonb,true);end if;
  if not coalesce((p_permissions->>'workorders.view')::boolean,false) then v_state:=jsonb_set(v_state,'{workOrders}','[]'::jsonb,true);end if;
  if not coalesce((p_permissions->>'appointments.view')::boolean,false) then v_state:=jsonb_set(v_state,'{appointments}','[]'::jsonb,true);end if;
  if not coalesce((p_permissions->>'cash.view')::boolean,false) then
    v_state:=jsonb_set(v_state,'{cashAccounts}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{cashMovements}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{expenses}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{fixedAssets}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{expenseCategories}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{assetCategories}','[]'::jsonb,true);
    v_state:=jsonb_set(v_state,'{partnerAccounts}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{partnerExpenses}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{partnerPayments}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'warranty.view')::boolean,false) then v_state:=jsonb_set(v_state,'{warrantyCases}','[]'::jsonb,true);end if;
  -- Market reports are read-only for staff; the existing save RPC preserves unknown fields for non-admins.
  if not coalesce((p_permissions->>'reports.view')::boolean,false) then v_state:=jsonb_set(v_state,'{audit}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{reversals}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{marketReports}','[]'::jsonb,true);end if;
  -- Non-admin projection denies unknown future fields by default.
  for v_key in select jsonb_object_keys(v_state) loop
    if not (v_key = any(v_known_fields)) then v_state:=v_state-v_key; end if;
  end loop;
  return v_state;
end;
$$;

create or replace function public.save_rehber_workspace_state(p_expected_revision bigint,p_state jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_org_id uuid; v_role public.member_role; v_permissions jsonb; v_revision bigint;
  v_old_state jsonb; v_state jsonb; v_key text; v_old_value jsonb; v_new_value jsonb;
  v_visible boolean; v_view_module text; v_modules text[]; v_module text; v_has_write boolean:=false;
  v_map jsonb:=jsonb_build_object(
    'models','inventory','items','inventory','purchaseInvoices','inventory','pendingPurchases','suppliers',
    'sales','sales,quick','returns','sales','payments','customers','customers','customers','suppliers','suppliers',
    'supplierPayments','suppliers','supplierCredits','suppliers,scrap','vehicles','vehicles','services','services',
    'products','products','inventoryMovements','products','workOrders','workorders','appointments','appointments',
    'warrantyCases','warranty','scrapBatteries','scrap','scrapDeposits','scrap','scrapMovements','scrap',
    'scrapPriceLists','scrap','cashAccounts','cash','cashMovements','cash','expenses','cash','fixedAssets','cash',
    'partnerAccounts','cash','partnerExpenses','cash','partnerPayments','cash'
  );
begin
  select m.organization_id,m.role,public.rehber_effective_permissions(m.role,m.permissions)
    into v_org_id,v_role,v_permissions
  from public.organization_members m where m.user_id=auth.uid() order by m.created_at limit 1;
  if v_org_id is null then raise exception using errcode='42501',message='Kullanıcının Rehber Oto kuruluş üyeliği yok.'; end if;
  if p_state is null or jsonb_typeof(p_state)<>'object' then raise exception using errcode='22023',message='Uygulama kaydı geçerli JSON nesnesi olmalı.'; end if;

  insert into public.rehber_workspace_state(organization_id,state,revision,updated_by)
    values(v_org_id,'{}'::jsonb,0,auth.uid()) on conflict(organization_id) do nothing;
  select s.revision,s.state into v_revision,v_old_state
    from public.rehber_workspace_state s where s.organization_id=v_org_id for update;
  if v_revision<>p_expected_revision then raise exception using errcode='40001',message='workspace_conflict: Bulut verisi başka bir kullanıcı tarafından güncellendi.'; end if;

  v_state:=coalesce(v_old_state,'{}'::jsonb);
  for v_key in select jsonb_object_keys(v_map) loop
    if not (p_state ? v_key) then continue; end if;
    v_old_value:=coalesce(v_old_state->v_key,'[]'::jsonb);v_new_value:=p_state->v_key;
    if v_old_value is not distinct from v_new_value then continue; end if;
    v_view_module:=v_map->>v_key;v_modules:=string_to_array(v_view_module,',');v_visible:=false;
    foreach v_module in array v_modules loop
      if coalesce((v_permissions->(v_module||'.view'))='true'::jsonb,false) then v_visible:=true; end if;
    end loop;
    if v_key='payments' and coalesce((v_permissions->'customers.view')='true'::jsonb,false) then v_visible:=true; end if;
    if not public.rehber_workspace_collection_authorized(v_key,v_old_value,v_new_value,v_old_state,p_state,v_role,v_permissions,v_visible) then
      raise exception using errcode='42501',message='Bu kaydetme isteğinde en az bir kayıt için işlem türüne uygun yetki yok. Kayıtlar değiştirilmedi.';
    end if;
    if v_role='service' and v_key='warrantyCases' and v_visible then
      -- Preserve private financial evidence and any future admin-only fields.
      v_new_value:=public.rehber_merge_service_array(v_old_value,v_new_value,array[
        'id','caseNumber','itemId','itemSerialSnapshot','modelSnapshot','saleId','customerId','vehicleId','date','acceptedDate','status','complaint',
        'scopeSnapshot','saleDateSnapshot','invoiceNoSnapshot','warrantyStartSnapshot','warrantyEndSnapshot','measurements','testNotes','documentReference',
        'supplierId','supplierNameSnapshot','supplierAction','trackingNo','shippingMethod','sentAt','decisionReason','resolution','decisionAt',
        'returnedAt','returnNote','oldItemDisposition','replacementItemId','replacementSerialSnapshot','replacementReservedAt','replacementDeliveredAt',
        'deliveredAt','closedAt','cancelledAt','cancellationReason','reopenReason','manualWarrantyEnd','manualWarrantyReason','responsible','createdAt','updatedAt','history'
      ]);
    elsif not v_visible then
      v_new_value:=public.rehber_merge_hidden_collection(v_key,v_old_value,v_new_value,v_old_state,p_state,v_role,v_permissions);
    end if;
    v_state:=jsonb_set(v_state,array[v_key],v_new_value,true);v_has_write:=true;
  end loop;

  if v_role<>'admin' then
    -- Shared category lists and unknown/new fields stay administrator-only.
    v_state:=jsonb_set(v_state,'{expenseCategories}',coalesce(v_old_state->'expenseCategories','[]'::jsonb),true);
    v_state:=jsonb_set(v_state,'{assetCategories}',coalesce(v_old_state->'assetCategories','[]'::jsonb),true);
    for v_key in
      select key from (
        select jsonb_object_keys(coalesce(v_old_state,'{}'::jsonb)) as key
        union select jsonb_object_keys(p_state) as key
      ) all_keys where not (v_map ? key) and key not in ('audit','reversals','expenseCategories','assetCategories')
    loop
      if v_old_state ? v_key then v_state:=jsonb_set(v_state,array[v_key],v_old_state->v_key,true); else v_state:=v_state-v_key; end if;
    end loop;

    -- A reversal is accepted only when it is new, references a real old record,
    -- and the actor has that module's explicit undo permission.
    for v_new_value in select value from jsonb_array_elements(case when jsonb_typeof(p_state->'reversals')='array' then p_state->'reversals' else '[]'::jsonb end) loop
      if not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(v_old_state->'reversals')='array' then v_old_state->'reversals' else '[]'::jsonb end) old_reversal where old_reversal->>'id'=v_new_value->>'id')
        and not public.rehber_new_reversal_authorized(v_new_value,v_old_state,p_state,v_role,v_permissions) then
        raise exception using errcode='42501',message='Geri alma kaydı mevcut bir işlem ve geri alma izniyle eşleşmiyor.';
      end if;
    end loop;
    v_state:=jsonb_set(v_state,'{audit}',public.rehber_merge_audit_append_only(v_old_state->'audit',p_state->'audit'),true);
    v_state:=jsonb_set(v_state,'{reversals}',public.rehber_merge_append_only(v_old_state->'reversals',p_state->'reversals'),true);
  else
    v_state:=p_state;
  end if;
  if not v_has_write and v_role<>'admin' then
    raise exception using errcode='42501',message='Bu hesapta kaydedilecek bir işlem için yetki bulunmuyor.';
  end if;
  update public.rehber_workspace_state s set state=v_state,revision=s.revision+1,updated_at=pg_catalog.now(),updated_by=auth.uid()
    where s.organization_id=v_org_id returning s.revision into v_revision;
  return v_revision;
end;
$$;

create or replace function public.rehber_validate_workspace_warranty_invariants()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old_state jsonb := '{}'::jsonb;
  v_cases jsonb;
  v_case jsonb;
  v_prior jsonb;
  v_id text;
  v_item_id text;
  v_serial text;
  v_status text;
  v_prior_status text;
  v_next_status text;
  v_history jsonb;
  v_prior_history jsonb;
  v_count integer;
  v_index integer;
  v_valid_transition boolean;
begin
  if tg_op='UPDATE' then v_old_state:=coalesce(old.state,'{}'::jsonb); end if;
  if tg_op='UPDATE' and (v_old_state->'warrantyCases') is not distinct from (new.state->'warrantyCases') then return new; end if;

  -- A warranty file must not smuggle a sale, payment, stock, return or ledger edit into the same state save.
  if tg_op='UPDATE' and (
    v_old_state->'items' is distinct from new.state->'items' or
    v_old_state->'sales' is distinct from new.state->'sales' or
    v_old_state->'returns' is distinct from new.state->'returns' or
    v_old_state->'payments' is distinct from new.state->'payments' or
    v_old_state->'cashMovements' is distinct from new.state->'cashMovements' or
    v_old_state->'inventoryMovements' is distinct from new.state->'inventoryMovements' or
    v_old_state->'supplierPayments' is distinct from new.state->'supplierPayments' or
    v_old_state->'supplierCredits' is distinct from new.state->'supplierCredits'
  ) then raise exception using errcode='23514',message='Garanti dosyası satış, tahsilat, stok veya muhasebe hareketiyle aynı anda değiştirilemez.'; end if;

  v_cases:=coalesce(new.state->'warrantyCases','[]'::jsonb);
  if jsonb_typeof(v_cases)<>'array' then raise exception using errcode='23514',message='Garanti dosyaları listesi geçersiz.'; end if;
  for v_case in select value from jsonb_array_elements(v_cases) loop
    v_id:=nullif(v_case->>'id','');v_status:=coalesce(v_case->>'status','open');v_item_id:=coalesce(v_case->>'itemId','');v_serial:=upper(btrim(coalesce(v_case->>'itemSerialSnapshot','')));
    if v_id is null then raise exception using errcode='23514',message='Garanti dosyasının kimliği eksik.'; end if;
    select count(*) into v_count from jsonb_array_elements(v_cases) row_data where row_data->>'id'=v_id;
    if v_count<>1 then raise exception using errcode='23505',message='Garanti dosyası kimliği yineleniyor.'; end if;
    if v_status not in ('open','testing','sent_to_supplier','waiting_supplier','approved','rejected','returned','delivered','closed','cancelled') then raise exception using errcode='23514',message='Garanti dosyası aşaması tanınmıyor.'; end if;
    select value into v_prior from jsonb_array_elements(coalesce(v_old_state->'warrantyCases','[]'::jsonb)) where value->>'id'=v_id limit 1;

    if v_prior is null then
      if v_serial='' or coalesce(v_case->>'complaint','')='' or coalesce(v_case->>'acceptedDate',v_case->>'date','') !~ '^\d{4}-\d{2}-\d{2}$'
        or pg_catalog.to_char(pg_catalog.to_date(coalesce(v_case->>'acceptedDate',v_case->>'date'),'YYYY-MM-DD'),'YYYY-MM-DD')<>coalesce(v_case->>'acceptedDate',v_case->>'date')
        or pg_catalog.to_date(coalesce(v_case->>'acceptedDate',v_case->>'date'),'YYYY-MM-DD')>current_date then
        raise exception using errcode='23514',message='Yeni garanti başvurusu için seri, şikâyet ve geçerli başvuru tarihi gerekir.';
      end if;
      if v_item_id<>'' and not exists(select 1 from jsonb_array_elements(coalesce(new.state->'items','[]'::jsonb)) item where item->>'id'=v_item_id and upper(btrim(coalesce(item->>'serial','')))=v_serial) then
        raise exception using errcode='23514',message='Garanti dosyasının seri bağlantısı stok kaydıyla eşleşmiyor.';
      end if;
      if v_item_id='' and v_case->'scopeSnapshot'->>'code'<>'external' then raise exception using errcode='23514',message='Stokta olmayan seri yalnız harici başvuru olarak açılabilir.'; end if;
      if coalesce(v_case->'scopeSnapshot'->>'code','external')<>'in_warranty' and coalesce(v_case->'scopeSnapshot'->>'reason','')='' then raise exception using errcode='23514',message='Harici veya garanti dışı başvuru için inceleme gerekçesi gerekir.'; end if;
      if coalesce(v_case->>'saleId','')<>'' and not exists(select 1 from jsonb_array_elements(coalesce(new.state->'sales','[]'::jsonb)) sale where sale->>'id'=v_case->>'saleId' and sale->>'itemId'=v_item_id and coalesce(sale->>'customerId','')=coalesce(v_case->>'customerId','')) then
        raise exception using errcode='23514',message='Garanti dosyasının ilk satış bağlantısı doğrulanamadı.';
      end if;
      if coalesce(v_case->>'customerId','')<>'' and not exists(select 1 from jsonb_array_elements(coalesce(new.state->'customers','[]'::jsonb)) customer_row where customer_row->>'id'=v_case->>'customerId') then
        raise exception using errcode='23514',message='Garanti dosyasının müşterisi bulunamadı.';
      end if;
      if coalesce(v_case->>'vehicleId','')<>'' and not exists(select 1 from jsonb_array_elements(coalesce(new.state->'vehicles','[]'::jsonb)) vehicle where vehicle->>'id'=v_case->>'vehicleId' and coalesce(vehicle->>'customerId','')=coalesce(v_case->>'customerId','')) then
        raise exception using errcode='23514',message='Garanti dosyasının aracı seçilen müşteriye bağlı değil.';
      end if;
      select count(*) into v_count from jsonb_array_elements(v_cases) row_data where row_data->>'caseNumber'=v_case->>'caseNumber';
      if v_case->>'caseNumber' is null or v_count<>1 then raise exception using errcode='23505',message='Garanti dosya numarası eksik veya tekrar ediyor.'; end if;
      if jsonb_typeof(v_case->'history')<>'array' or jsonb_array_length(v_case->'history')<1 then raise exception using errcode='23514',message='Yeni garanti başvurusu ilk aşama geçmişini içermeli.'; end if;
      if v_status<>'open' then raise exception using errcode='23514',message='Yeni garanti başvurusu yalnız ilk aşamada açılabilir.'; end if;
      select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'items','[]'::jsonb)) item where upper(btrim(coalesce(item->>'serial','')))=v_serial;
      if v_item_id<>'' and v_count<>1 then raise exception using errcode='23505',message='Garanti seri numarası stokta tekil olmalı.'; end if;
      if exists(select 1 from jsonb_array_elements(v_cases) other where other->>'id'<>v_id and coalesce(other->>'status','open') not in ('closed','cancelled') and ((v_item_id<>'' and other->>'itemId'=v_item_id) or upper(btrim(coalesce(other->>'itemSerialSnapshot','')))=v_serial)) then raise exception using errcode='23505',message='Seri numarası için açık garanti dosyası zaten var.'; end if;
    else
      if coalesce(v_prior->>'itemId','')<>v_item_id or upper(btrim(coalesce(v_prior->>'itemSerialSnapshot','')))<>v_serial
        or coalesce(v_prior->>'saleId','')<>coalesce(v_case->>'saleId','')
        or coalesce(v_prior->>'customerId','')<>coalesce(v_case->>'customerId','')
        or coalesce(v_prior->>'vehicleId','')<>coalesce(v_case->>'vehicleId','')
        or coalesce(v_prior->>'caseNumber','')<>coalesce(v_case->>'caseNumber','')
        or coalesce(v_prior->>'modelSnapshot','')<>coalesce(v_case->>'modelSnapshot','')
        or coalesce(v_prior->>'saleDateSnapshot','')<>coalesce(v_case->>'saleDateSnapshot','')
        or coalesce(v_prior->>'invoiceNoSnapshot','')<>coalesce(v_case->>'invoiceNoSnapshot','')
        or coalesce(v_prior->>'warrantyStartSnapshot','')<>coalesce(v_case->>'warrantyStartSnapshot','')
        or coalesce(v_prior->>'warrantyEndSnapshot','')<>coalesce(v_case->>'warrantyEndSnapshot','')
        or v_prior->'scopeSnapshot' is distinct from v_case->'scopeSnapshot'
        or coalesce(v_prior->>'acceptedDate',v_prior->>'date','')<>coalesce(v_case->>'acceptedDate',v_case->>'date','') then
        raise exception using errcode='23514',message='Garanti dosyasının seri, ilk satış müşterisi ve başvuru anı bağlantısı değiştirilemez.';
      end if;
      v_prior_status:=coalesce(v_prior->>'status','open');
      if v_prior_status<>v_status then
        v_valid_transition:=case v_prior_status
          when 'open' then v_status in ('testing','sent_to_supplier','cancelled')
          when 'testing' then v_status in ('open','sent_to_supplier','approved','rejected','cancelled')
          when 'sent_to_supplier' then v_status in ('waiting_supplier','approved','rejected')
          when 'waiting_supplier' then v_status in ('approved','rejected')
          when 'approved' then v_status in ('approved','returned','delivered')
          when 'rejected' then v_status in ('returned','delivered')
          when 'returned' then v_status='delivered'
          when 'delivered' then v_status='closed'
          when 'closed' then v_status='open'
          else false end;
        if not v_valid_transition then raise exception using errcode='23514',message='Garanti dosyası için geçersiz aşama geçişi.'; end if;
        v_history:=v_case->'history';v_prior_history:=v_prior->'history';
        if jsonb_typeof(v_history)<>'array' or jsonb_array_length(v_history)<>coalesce(jsonb_array_length(v_prior_history),0)+1 then raise exception using errcode='23514',message='Aşama değişikliği için tam bir yeni denetim geçmişi satırı gerekir.'; end if;
        v_index:=jsonb_array_length(v_prior_history);
        if v_history->v_index->>'from'<>v_prior_status or v_history->v_index->>'to'<>v_status then raise exception using errcode='23514',message='Garanti aşaması geçmişi değişiklikle eşleşmiyor.'; end if;
      elsif (v_case->'history') is distinct from (v_prior->'history') then
        v_history:=v_case->'history';v_prior_history:=v_prior->'history';
        if v_prior_status<>'approved' or coalesce(v_prior->>'replacementItemId','')=coalesce(v_case->>'replacementItemId','')
          or jsonb_typeof(v_history)<>'array' or jsonb_array_length(v_history)<>coalesce(jsonb_array_length(v_prior_history),0)+1 then
          raise exception using errcode='23514',message='Garanti geçmişi yalnız onaylı ikamenin değiştirilmesi veya aşama değişikliğinde eklenebilir.';
        end if;
        v_index:=jsonb_array_length(v_prior_history);
        if v_history->v_index->>'from'<>'approved' or v_history->v_index->>'to'<>'approved' then raise exception using errcode='23514',message='İkame değişikliği geçmişi onay durumuyla eşleşmiyor.'; end if;
      end if;
      if v_status='sent_to_supplier' and (coalesce(v_case->>'supplierId','')='' or coalesce(v_case->>'sentAt','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(v_case->>'shippingMethod','') not in ('cargo','hand_delivery','other') or (v_case->>'shippingMethod'='cargo' and coalesce(v_case->>'trackingNo','')='')) then
        raise exception using errcode='23514',message='Tedarikçiye gönderim için tedarikçi, tarih, yöntem ve gerekiyorsa takip numarası gerekir.';
      end if;
      if v_status='waiting_supplier' and coalesce(v_case->>'supplierId','')='' then raise exception using errcode='23514',message='Tedarikçi yanıtı bekleyen dosyada tedarikçi seçilmelidir.'; end if;
      if v_status in ('approved','rejected') and coalesce(v_case->>'decisionReason','')='' then raise exception using errcode='23514',message='Tedarikçi kararı gerekçe içermelidir.'; end if;
      if v_status='approved' and coalesce(v_case->>'resolution','') not in ('repair','replace','credit','no_fault','other') then raise exception using errcode='23514',message='Tedarikçi kabul kararı geçerli bir sonuç içermelidir.'; end if;
      if v_status='returned' and (coalesce(v_case->>'returnedAt','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(v_case->>'oldItemDisposition','') not in ('supplier','quarantine','customer','scrap','other','stock_after_inspection')) then raise exception using errcode='23514',message='Geri gelen ürünün tarihi ve fiziksel yeri kaydedilmelidir.'; end if;
      if v_status in ('delivered','closed') and coalesce(v_case->>'deliveredAt','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception using errcode='23514',message='Müşteriye teslim tarihi kaydedilmelidir.'; end if;
      if v_status='closed' and (v_prior_status<>'delivered' or coalesce(v_case->>'closedAt','') !~ '^\d{4}-\d{2}-\d{2}$') then raise exception using errcode='23514',message='Dosya teslimden sonra kapanış tarihiyle kapatılabilir.'; end if;
      if v_status='cancelled' and coalesce(v_case->>'cancellationReason','')='' then raise exception using errcode='23514',message='Garanti dosyası iptali gerekçe içermelidir.'; end if;
      if v_status='open' and v_prior_status='closed' and coalesce(v_case->>'reopenReason','')='' then raise exception using errcode='23514',message='Kapalı garanti dosyasını yeniden açmak için gerekçe gerekir.'; end if;
    end if;

    if v_status not in ('closed','cancelled') and (v_prior is null or coalesce(v_prior->>'status','open')<>v_status)
      and exists(select 1 from jsonb_array_elements(v_cases) other where other->>'id'<>v_id and coalesce(other->>'status','open') not in ('closed','cancelled') and ((v_item_id<>'' and other->>'itemId'=v_item_id) or upper(btrim(coalesce(other->>'itemSerialSnapshot','')))=v_serial)) then
      raise exception using errcode='23505',message='Seri numarası için başka bir açık garanti dosyası var.';
    end if;

    if v_status in ('sent_to_supplier','waiting_supplier','approved','rejected','returned','delivered','closed') and coalesce(v_case->>'supplierId','')<>''
      and not exists(select 1 from jsonb_array_elements(coalesce(new.state->'suppliers','[]'::jsonb)) supplier where supplier->>'id'=v_case->>'supplierId')
      and coalesce(v_prior->>'supplierId','')<>coalesce(v_case->>'supplierId','') then
      raise exception using errcode='23514',message='Garanti dosyasındaki tedarikçi kayıtlı tedarikçiyle eşleşmiyor.';
    end if;

    if coalesce(v_case->>'replacementItemId','')<>'' then
      select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'items','[]'::jsonb)) item where item->>'id'=v_case->>'replacementItemId' and item->>'status'='stock';
      if v_count<>1 or exists(select 1 from jsonb_array_elements(coalesce(new.state->'sales','[]'::jsonb)) sale where sale->>'itemId'=v_case->>'replacementItemId') then raise exception using errcode='23514',message='İkame seri stokta olmalı ve satışa bağlı olmamalı.'; end if;
      if coalesce(v_case->>'resolution','')<>'replace' or coalesce(v_case->>'replacementSerialSnapshot','')='' or not exists(select 1 from jsonb_array_elements(coalesce(new.state->'items','[]'::jsonb)) item where item->>'id'=v_case->>'replacementItemId' and upper(btrim(coalesce(item->>'serial','')))=upper(btrim(v_case->>'replacementSerialSnapshot'))) then raise exception using errcode='23514',message='İkame sonucu ve seri anlık görüntüsü stok kaydıyla eşleşmeli.'; end if;
      if exists(select 1 from jsonb_array_elements(v_cases) other where other->>'id'<>v_id and coalesce(other->>'status','open')<>'cancelled' and other->>'replacementItemId'=v_case->>'replacementItemId') then raise exception using errcode='23505',message='İkame seri başka garanti dosyasına ayrılmış.'; end if;
    elsif v_status in ('approved','returned','delivered','closed') and coalesce(v_case->>'resolution','')='replace' then
      raise exception using errcode='23514',message='Onaylanan değişim dosyasında ikame seri bağlantısı gerekli.';
    end if;
  end loop;

  -- Retain immutable history: old events are never removed or rewritten.
  for v_prior in select value from jsonb_array_elements(coalesce(v_old_state->'warrantyCases','[]'::jsonb)) loop
    v_id:=v_prior->>'id';
    if not exists(select 1 from jsonb_array_elements(v_cases) current_case where current_case->>'id'=v_id) then raise exception using errcode='23514',message='Garanti dosyaları silinemez; iptal veya kapatın.'; end if;
    select value into v_case from jsonb_array_elements(v_cases) where value->>'id'=v_id limit 1;
    v_prior_history:=v_prior->'history';v_history:=v_case->'history';
    if jsonb_typeof(v_prior_history)='array' then
      if jsonb_typeof(v_history)<>'array' or jsonb_array_length(v_history)<jsonb_array_length(v_prior_history) then raise exception using errcode='23514',message='Garanti aşama geçmişi silinemez.'; end if;
      for v_index in 0..jsonb_array_length(v_prior_history)-1 loop
        if v_prior_history->v_index is distinct from v_history->v_index then raise exception using errcode='23514',message='Garanti aşama geçmişi değiştirilemez.'; end if;
      end loop;
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists rehber_workspace_warranty_invariants on public.rehber_workspace_state;
create trigger rehber_workspace_warranty_invariants
before insert or update of state on public.rehber_workspace_state
for each row execute function public.rehber_validate_workspace_warranty_invariants();

revoke all on function public.rehber_validate_workspace_warranty_invariants() from public,anon,authenticated;
revoke all on function public.rehber_service_view(jsonb) from public,anon,authenticated;
revoke all on function public.rehber_permission_view(jsonb,jsonb,public.member_role) from public,anon,authenticated;
revoke all on function public.save_rehber_workspace_state(bigint,jsonb) from public,anon;
grant execute on function public.save_rehber_workspace_state(bigint,jsonb) to authenticated;
COMMIT;
