-- Enforce manually selected create/edit/delete/undo permissions at the RPC
-- boundary. This migration is forward-only and must be validated in staging.
begin;

create or replace function public.rehber_can_write_operation(
  p_role public.member_role,p_permissions jsonb,p_module text,p_operation text
)
returns boolean
language sql immutable security definer set search_path = ''
as $$
  select p_role='admin'
    or coalesce((p_permissions->(p_module||'.'||p_operation))='true'::jsonb,false);
$$;

create or replace function public.rehber_new_reversal_matches(
  p_old_state jsonb,p_new_state jsonb,p_key text,p_old_row jsonb
)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists(
    select 1
    from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
    where r.item->>'id' is not null
      and not exists(
        select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'reversals')='array' then p_old_state->'reversals' else '[]'::jsonb end) prior(item)
        where prior.item->>'id'=r.item->>'id'
      )
      and (
        r.item->'record'=p_old_row
        or coalesce(r.item->'items','[]'::jsonb) @> jsonb_build_array(p_old_row)
        or coalesce(r.item->'services','[]'::jsonb) @> jsonb_build_array(p_old_row)
        or coalesce(r.item->'scraps','[]'::jsonb) @> jsonb_build_array(p_old_row)
        or coalesce(r.item->'deposits','[]'::jsonb) @> jsonb_build_array(p_old_row)
        or coalesce(r.item->'credits','[]'::jsonb) @> jsonb_build_array(p_old_row)
        or (p_key='items' and r.item->'record'->>'itemId'=p_old_row->>'id')
      )
  );
$$;

create or replace function public.rehber_collection_operation_allowed(
  p_key text,p_operation text,p_old_row jsonb,p_new_row jsonb,
  p_old_state jsonb,p_new_state jsonb,p_role public.member_role,p_permissions jsonb
)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_modules text[];
  v_module text;
  v_allowed boolean:=false;
  v_id text;
begin
  v_modules:=case p_key
    when 'models' then array['inventory']
    when 'items' then array['inventory']
    when 'purchaseInvoices' then array['inventory']
    when 'pendingPurchases' then array['suppliers']
    when 'sales' then array['sales','quick']
    when 'returns' then array[]::text[]
    when 'payments' then array['sales','quick','cash']
    when 'customers' then array['customers']
    when 'suppliers' then array['suppliers']
    when 'supplierPayments' then array['suppliers','cash']
    when 'supplierCredits' then array['suppliers','scrap']
    when 'vehicles' then array['vehicles']
    when 'services' then array['services']
    when 'products' then array['products']
    when 'inventoryMovements' then array['products']
    when 'workOrders' then array['workorders']
    when 'appointments' then array['appointments']
    when 'warrantyCases' then array['warranty']
    when 'scrapBatteries' then array['scrap']
    when 'scrapDeposits' then array['scrap']
    when 'scrapMovements' then array['scrap']
    when 'scrapPriceLists' then array['scrap']
    when 'cashAccounts' then array['cash']
    when 'cashMovements' then array['cash']
    when 'expenses' then array['cash']
    when 'fixedAssets' then array['cash']
    when 'partnerAccounts' then array['cash']
    when 'partnerExpenses' then array['cash']
    when 'partnerPayments' then array['cash']
    else array[]::text[] end;
  foreach v_module in array v_modules loop
    if public.rehber_can_write_operation(p_role,p_permissions,v_module,p_operation) then
      v_allowed:=true;
    end if;
  end loop;
  if v_allowed
      and not (p_key='returns' and p_operation='create')
      and not (p_key='items' and p_operation='edit' and p_old_row->>'status' is distinct from p_new_row->>'status')
      and not (p_key='payments' and p_operation='create' and nullif(p_new_row->>'returnId','') is not null) then
    return true;
  end if;
  if p_old_row is null and p_operation<>'create' then return false; end if;
  v_id:=p_old_row->>'id';

  -- A sale creates these linked side effects in one atomic workspace save.
  if p_operation='create' and p_key in ('services','scrapBatteries','scrapDeposits')
      and nullif(p_new_row->>'saleId','') is not null
      and exists(
        select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'sales')='array' then p_new_state->'sales' else '[]'::jsonb end) s(item)
        where s.item->>'id'=p_new_row->>'saleId'
          and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'sales')='array' then p_old_state->'sales' else '[]'::jsonb end) prior(item) where prior.item->>'id'=s.item->>'id')
      ) then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','create')
      or public.rehber_can_write_operation(p_role,p_permissions,'quick','create');
  end if;
  if p_operation='create' and p_key='items'
      and nullif(p_new_row->>'pendingPurchaseId','') is not null
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'pendingPurchases')='array' then p_old_state->'pendingPurchases' else '[]'::jsonb end) pending(item) where pending.item->>'id'=p_new_row->>'pendingPurchaseId') then
    return public.rehber_can_write_operation(p_role,p_permissions,'suppliers','create');
  end if;
  if p_operation='create' and p_key='customers'
      and exists(
        select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'sales')='array' then p_new_state->'sales' else '[]'::jsonb end) sale(item)
        where sale.item->>'customerId'=p_new_row->>'id'
          and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'sales')='array' then p_old_state->'sales' else '[]'::jsonb end) prior(item) where prior.item->>'id'=sale.item->>'id')
      ) then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','create')
      or public.rehber_can_write_operation(p_role,p_permissions,'quick','create');
  end if;
  if p_operation='create' and p_key='customers'
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'workOrders')='array' then p_new_state->'workOrders' else '[]'::jsonb end) work_order(item)
        where work_order.item->>'customerId'=p_new_row->>'id'
          and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'workOrders')='array' then p_old_state->'workOrders' else '[]'::jsonb end) prior(item) where prior.item->>'id'=work_order.item->>'id')) then
    return public.rehber_can_write_operation(p_role,p_permissions,'workorders','create');
  end if;
  if p_operation='create' and p_key='vehicles'
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'workOrders')='array' then p_new_state->'workOrders' else '[]'::jsonb end) work_order(item)
        where work_order.item->>'vehicleId'=p_new_row->>'id'
          and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'workOrders')='array' then p_old_state->'workOrders' else '[]'::jsonb end) prior(item) where prior.item->>'id'=work_order.item->>'id')) then
    return public.rehber_can_write_operation(p_role,p_permissions,'workorders','create');
  end if;
  if p_operation='create' and p_key='inventoryMovements'
      and p_new_row->>'sourceType'='sale'
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'sales')='array' then p_new_state->'sales' else '[]'::jsonb end) s(item) where s.item->>'id'=p_new_row->>'sourceId'
        and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'sales')='array' then p_old_state->'sales' else '[]'::jsonb end) prior(item) where prior.item->>'id'=s.item->>'id')) then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','create')
      or public.rehber_can_write_operation(p_role,p_permissions,'quick','create');
  end if;
  if p_operation='create' and p_key='inventoryMovements'
      and p_new_row->>'sourceType'='sale_reversal'
      and public.rehber_can_write_operation(p_role,p_permissions,'sales','undo') then
    return true;
  end if;
  if p_operation='create' and p_key='cashMovements'
      and p_new_row->>'sourceType'='supplier_credit_receipt_reversal'
      and public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo') then
    return true;
  end if;
  if p_operation='create' and p_key='inventoryMovements'
      and p_new_row->>'sourceType'='work_order'
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'workOrders')='array' then p_new_state->'workOrders' else '[]'::jsonb end) w(item) where w.item->>'id'=p_new_row->>'sourceId') then
    return public.rehber_can_write_operation(p_role,p_permissions,'workorders','create')
      or public.rehber_can_write_operation(p_role,p_permissions,'workorders','edit');
  end if;
  if p_operation='create' and p_key='cashMovements'
      and p_new_row->>'sourceType'='payment'
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'payments')='array' then p_new_state->'payments' else '[]'::jsonb end) pay(item) where pay.item->>'id'=p_new_row->>'sourceId' and nullif(pay.item->>'saleId','') is not null) then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','create')
      or public.rehber_can_write_operation(p_role,p_permissions,'quick','create');
  end if;
  if p_operation='create' and p_key='returns'
      and p_new_row->>'itemId' is not null
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'items')='array' then p_new_state->'items' else '[]'::jsonb end) i(item) where i.item->>'id'=p_new_row->>'itemId' and i.item->>'status'='returned') then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','undo');
  end if;

  if p_operation='edit' and p_key='items'
      and p_old_row->>'status'='stock' and p_new_row->>'status'='sold'
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'sales')='array' then p_new_state->'sales' else '[]'::jsonb end) s(item) where s.item->>'itemId'=v_id
        and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'sales')='array' then p_old_state->'sales' else '[]'::jsonb end) prior(item) where prior.item->>'id'=s.item->>'id')) then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','create')
      or public.rehber_can_write_operation(p_role,p_permissions,'quick','create');
  end if;
  if p_operation='edit' and p_key='items'
      and p_old_row->>'status'='sold' and p_new_row->>'status'='returned'
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'returns')='array' then p_new_state->'returns' else '[]'::jsonb end) r(item)
        where r.item->>'itemId'=v_id and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'returns')='array' then p_old_state->'returns' else '[]'::jsonb end) prior(item) where prior.item->>'id'=r.item->>'id')) then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','undo');
  end if;
  if p_operation='edit' and p_key='items' and p_old_row->>'status' is distinct from p_new_row->>'status' then
    return false;
  end if;
  if p_operation='undo' and p_key='items'
      and p_old_row->>'status'='sold' and p_new_row->>'status'='stock'
      and public.rehber_new_reversal_matches(p_old_state,p_new_state,p_key,p_old_row) then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','undo');
  end if;
  if p_operation='undo' and p_key='items'
      and public.rehber_new_reversal_matches(p_old_state,p_new_state,p_key,p_old_row)
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
        where r.item->>'type'='pending_receipt' and r.item->'record'=p_old_row) then
    return public.rehber_can_write_operation(p_role,p_permissions,'suppliers','undo');
  end if;
  if p_operation='undo' and p_key='pendingPurchases'
      and public.rehber_can_write_operation(p_role,p_permissions,'suppliers','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
        where r.item->>'type'='pending_receipt' and r.item->'record'->>'pendingPurchaseId'=v_id) then
    return true;
  end if;
  if p_operation='undo' and p_key='scrapBatteries'
      and public.rehber_can_write_operation(p_role,p_permissions,'scrap','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
        where r.item->>'type'='scrap_disposal' and r.item->'record'->>'scrapId'=v_id) then
    return true;
  end if;
  if p_operation='undo' and p_key='scrapDeposits'
      and public.rehber_can_write_operation(p_role,p_permissions,'scrap','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
        where r.item->>'type'='scrap_receipt' and r.item->'record'->>'id'=p_old_row->>'scrapId') then
    return true;
  end if;
  if p_operation='create' and p_key='payments'
      and p_new_row->>'returnId' is not null
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'returns')='array' then p_new_state->'returns' else '[]'::jsonb end) r(item) where r.item->>'id'=p_new_row->>'returnId') then
    return public.rehber_can_write_operation(p_role,p_permissions,'sales','undo');
  end if;
  if p_operation='undo' and p_key='workOrders'
      and p_old_row->>'stage' is distinct from p_new_row->>'stage'
      and p_new_row->>'stage'='cancelled'
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'audit')='array' then p_new_state->'audit' else '[]'::jsonb end) a(item)
        where a.item->>'type'='work_order_reversal'
          and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'audit')='array' then p_old_state->'audit' else '[]'::jsonb end) prior(item) where prior.item->>'id'=a.item->>'id')) then
    return public.rehber_can_write_operation(p_role,p_permissions,'workorders','undo');
  end if;
  if p_operation='undo' and p_key='purchaseInvoices'
      and public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
        where r.item->>'type' in ('price_difference','price_difference_receipt')
          and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_row->'priceDifferences')='array' then p_old_row->'priceDifferences' else '[]'::jsonb end) d(item)
            where d.item->>'id'=case when r.item->>'type'='price_difference' then r.item->'record'->>'id' else d.item->>'id' end
              and (r.item->>'type'='price_difference' or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(d.item->'receipts')='array' then d.item->'receipts' else '[]'::jsonb end) receipt(item) where receipt.item->>'id'=r.item->'record'->>'id')))) then
    return true;
  end if;
  if p_operation='undo' and p_key='supplierCredits'
      and public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
        where r.item->>'type' like 'price_difference%'
          and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'purchaseInvoices')='array' then p_old_state->'purchaseInvoices' else '[]'::jsonb end) invoice(item),
            jsonb_array_elements(case when jsonb_typeof(invoice.item->'priceDifferences')='array' then invoice.item->'priceDifferences' else '[]'::jsonb end) d(item)
            where d.item->>'id'=coalesce(r.item->'record'->>'id',r.item->'record'->>'priceDifferenceId')
              or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(d.item->'receipts')='array' then d.item->'receipts' else '[]'::jsonb end) receipt(item) where receipt.item->>'id'=r.item->'record'->>'id'))) then
    return true;
  end if;
  if p_operation='undo' and p_key='models'
      and public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
        where r.item->>'type'='price_difference'
          and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(r.item->'record'->'modelAllocations')='array' then r.item->'record'->'modelAllocations' else '[]'::jsonb end) allocation(item) where allocation.item->>'modelId'=v_id)) then
    return true;
  end if;
  if p_operation='undo' and p_key in ('expenses','fixedAssets')
      and public.rehber_can_write_operation(p_role,p_permissions,'cash','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'reversals')='array' then p_new_state->'reversals' else '[]'::jsonb end) r(item)
        where r.item->>'type'='financial_payment' and r.item->'record'->>'ownerId'=v_id) then
    return true;
  end if;
  if p_operation in ('create','edit') and p_key='appointments'
      and p_new_row->>'workOrderId' is not null
      and (p_old_row is null or (
        p_old_row->>'workOrderId' is null
        and (p_old_row-'workOrderId'-'workOrderPreviousStatus'-'status'-'updatedAt'-'statusHistory')=
            (p_new_row-'workOrderId'-'workOrderPreviousStatus'-'status'-'updatedAt'-'statusHistory')
      ))
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'workOrders')='array' then p_new_state->'workOrders' else '[]'::jsonb end) w(item)
        where w.item->>'id'=p_new_row->>'workOrderId'
          and (
            w.item->>'customerId'=p_new_row->>'customerId'
            or (coalesce(p_new_row->>'customerId','')='' and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'customers')='array' then p_new_state->'customers' else '[]'::jsonb end) c(item)
              where c.item->>'id'=w.item->>'customerId' and lower(btrim(c.item->>'name'))=lower(btrim(p_new_row->>'customerName'))))
          )
          and (coalesce(p_new_row->>'vehicleId','')='' or w.item->>'vehicleId'=p_new_row->>'vehicleId')) then
    return public.rehber_can_write_operation(p_role,p_permissions,'workorders','create');
  end if;
  if p_operation='undo' and p_key='appointments'
      and p_old_row->>'workOrderId' is not null and p_new_row->>'workOrderId' is null
      and (p_old_row-'workOrderId'-'workOrderPreviousStatus'-'status'-'updatedAt'-'statusHistory')=
          (p_new_row-'workOrderId'-'workOrderPreviousStatus'-'status'-'updatedAt'-'statusHistory')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'workOrders')='array' then p_new_state->'workOrders' else '[]'::jsonb end) w(item) where w.item->>'id'=p_old_row->>'workOrderId' and w.item->>'stage'='cancelled') then
    return public.rehber_can_write_operation(p_role,p_permissions,'workorders','undo');
  end if;
  if p_operation='undo' and public.rehber_new_reversal_matches(p_old_state,p_new_state,p_key,p_old_row) then
    foreach v_module in array v_modules loop
      if public.rehber_can_write_operation(p_role,p_permissions,v_module,'undo') then return true; end if;
    end loop;
    if p_key in ('services','scrapBatteries','scrapDeposits','payments','inventoryMovements','returns') then
      return public.rehber_can_write_operation(p_role,p_permissions,'sales','undo');
    end if;
  end if;
  return false;
end;
$$;

create or replace function public.rehber_workspace_collection_authorized(
  p_key text,p_old jsonb,p_new jsonb,p_old_state jsonb,p_new_state jsonb,
  p_role public.member_role,p_permissions jsonb,p_visible boolean
)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_old jsonb; v_new jsonb; v_match jsonb; v_id text; v_operation text;
  v_old_count integer; v_new_count integer;
begin
  if p_old is not distinct from p_new then return true; end if;
  if jsonb_typeof(coalesce(p_old,'[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_new,'[]'::jsonb))<>'array' then return false; end if;
  for v_old in select value from jsonb_array_elements(coalesce(p_old,'[]'::jsonb)) loop
    v_id:=v_old->>'id';
    if v_id is null then return false; end if;
    select count(*) into v_old_count from jsonb_array_elements(coalesce(p_old,'[]'::jsonb)) row_data where row_data->>'id'=v_id;
    if v_old_count<>1 then return false; end if;
    select value into v_new from jsonb_array_elements(coalesce(p_new,'[]'::jsonb)) where value->>'id'=v_id limit 1;
    select count(*) into v_new_count from jsonb_array_elements(coalesce(p_new,'[]'::jsonb)) row_data where row_data->>'id'=v_id;
    if v_new_count>1 then return false; end if;
    if v_new is null then
      if not p_visible then continue; end if;
      v_operation:='delete';
      if public.rehber_collection_operation_allowed(p_key,v_operation,v_old,null,p_old_state,p_new_state,p_role,p_permissions) then continue; end if;
      if public.rehber_collection_operation_allowed(p_key,'undo',v_old,null,p_old_state,p_new_state,p_role,p_permissions) then continue; end if;
      return false;
    elsif v_old is distinct from v_new then
      if public.rehber_collection_operation_allowed(p_key,'edit',v_old,v_new,p_old_state,p_new_state,p_role,p_permissions) then continue; end if;
      if public.rehber_collection_operation_allowed(p_key,'undo',v_old,v_new,p_old_state,p_new_state,p_role,p_permissions) then continue; end if;
      return false;
    end if;
  end loop;
  for v_new in select value from jsonb_array_elements(coalesce(p_new,'[]'::jsonb)) loop
    v_id:=v_new->>'id';
    if v_id is null then return false; end if;
    select count(*) into v_new_count from jsonb_array_elements(coalesce(p_new,'[]'::jsonb)) row_data where row_data->>'id'=v_id;
    if v_new_count<>1 then return false; end if;
    select count(*) into v_old_count from jsonb_array_elements(coalesce(p_old,'[]'::jsonb)) row_data where row_data->>'id'=v_id;
    if v_old_count=0 then
      if not public.rehber_collection_operation_allowed(p_key,'create',null,v_new,p_old_state,p_new_state,p_role,p_permissions) then return false; end if;
    end if;
  end loop;
  return true;
end;
$$;

create or replace function public.rehber_new_reversal_authorized(
  p_reversal jsonb,p_old_state jsonb,p_new_state jsonb,p_role public.member_role,p_permissions jsonb
)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare v_type text:=p_reversal->>'type'; v_module text; v_key text; v_record jsonb:=p_reversal->'record'; v_operation text:='undo';
begin
  v_module:=case v_type
    when 'sale' then 'sales' when 'payment' then 'sales' when 'service' then 'services'
    when 'purchase_invoice' then 'inventory' when 'pending_receipt' then 'suppliers'
    when 'supplier_payment' then 'suppliers' when 'personal_payment' then 'cash'
    when 'financial_payment' then 'cash' when 'scrap_receipt' then 'scrap'
    when 'scrap_disposal' then 'scrap' when 'price_difference' then 'inventory'
    when 'price_difference_receipt' then 'inventory' else null end;
  if v_module is null or not public.rehber_can_write_operation(p_role,p_permissions,v_module,'undo') then return false; end if;
  if v_type in ('sale','payment') then v_key:=case when v_type='sale' then 'sales' else 'payments' end;
  elsif v_type='service' then v_key:='services';
  elsif v_type='purchase_invoice' then v_key:='purchaseInvoices';
  elsif v_type='pending_receipt' then v_key:='items';
  elsif v_type='supplier_payment' then v_key:='supplierPayments';
  elsif v_type='personal_payment' then v_key:='partnerPayments';
  elsif v_type='scrap_receipt' then v_key:='scrapBatteries';
  elsif v_type='scrap_disposal' then v_key:='scrapMovements';
  elsif v_type like 'price_difference%' then v_key:='supplierCredits';
  else v_key:=null; end if;
  if v_key is not null and public.rehber_new_reversal_matches(p_old_state,p_new_state,v_key,v_record) then return true; end if;
  if v_type='price_difference' then
    return public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo') and exists(
      select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'purchaseInvoices')='array' then p_old_state->'purchaseInvoices' else '[]'::jsonb end) invoice(item),
        jsonb_array_elements(case when jsonb_typeof(invoice.item->'priceDifferences')='array' then invoice.item->'priceDifferences' else '[]'::jsonb end) diff(item)
      where diff.item->>'id'=v_record->>'id'
    );
  end if;
  if v_type='price_difference_receipt' then
    return public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo') and exists(
      select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'purchaseInvoices')='array' then p_old_state->'purchaseInvoices' else '[]'::jsonb end) invoice(item),
        jsonb_array_elements(case when jsonb_typeof(invoice.item->'priceDifferences')='array' then invoice.item->'priceDifferences' else '[]'::jsonb end) diff(item),
        jsonb_array_elements(case when jsonb_typeof(diff.item->'receipts')='array' then diff.item->'receipts' else '[]'::jsonb end) receipt(item)
      where receipt.item=v_record
    );
  end if;
  if v_type='financial_payment' then
    return exists(
      select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'expenses')='array' then p_old_state->'expenses' else '[]'::jsonb end) owner(item),
      jsonb_array_elements(case when jsonb_typeof(owner.item->'payments')='array' then owner.item->'payments' else '[]'::jsonb end) payment(item)
      where payment.item=v_record->'payment'
    ) or exists(
      select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'fixedAssets')='array' then p_old_state->'fixedAssets' else '[]'::jsonb end) owner(item),
      jsonb_array_elements(case when jsonb_typeof(owner.item->'payments')='array' then owner.item->'payments' else '[]'::jsonb end) payment(item)
      where payment.item=v_record->'payment'
    );
  end if;
  return false;
end;
$$;

create or replace function public.rehber_merge_hidden_collection(
  p_key text,p_old jsonb,p_new jsonb,p_old_state jsonb,p_new_state jsonb,
  p_role public.member_role,p_permissions jsonb
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_old jsonb;v_new jsonb;v_id text;v_result jsonb:='[]'::jsonb;
begin
  for v_old in select value from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) loop
    v_id:=v_old->>'id';
    select value into v_new from jsonb_array_elements(case when jsonb_typeof(p_new)='array' then p_new else '[]'::jsonb end) where value->>'id'=v_id limit 1;
    if v_new is not null then
      v_result:=v_result||jsonb_build_array(v_new);
    elsif not public.rehber_collection_operation_allowed(p_key,'undo',v_old,null,p_old_state,p_new_state,p_role,p_permissions) then
      v_result:=v_result||jsonb_build_array(v_old);
    end if;
  end loop;
  for v_new in select value from jsonb_array_elements(case when jsonb_typeof(p_new)='array' then p_new else '[]'::jsonb end) loop
    if not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old)='array' then p_old else '[]'::jsonb end) old_row where old_row->>'id'=v_new->>'id') then
      v_result:=v_result||jsonb_build_array(v_new);
    end if;
  end loop;
  return v_result;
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
    if not v_visible then v_new_value:=public.rehber_merge_hidden_collection(v_key,v_old_value,v_new_value,v_old_state,p_state,v_role,v_permissions); end if;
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

revoke all on function public.rehber_can_write_operation(public.member_role,jsonb,text,text) from public,anon,authenticated;
revoke all on function public.rehber_new_reversal_matches(jsonb,jsonb,text,jsonb) from public,anon,authenticated;
revoke all on function public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) from public,anon,authenticated;
revoke all on function public.rehber_workspace_collection_authorized(text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb,boolean) from public,anon,authenticated;
revoke all on function public.rehber_new_reversal_authorized(jsonb,jsonb,jsonb,public.member_role,jsonb) from public,anon,authenticated;
revoke all on function public.rehber_merge_hidden_collection(text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) from public,anon,authenticated;
revoke all on function public.save_rehber_workspace_state(bigint,jsonb) from public,anon;
grant execute on function public.save_rehber_workspace_state(bigint,jsonb) to authenticated;
commit;
