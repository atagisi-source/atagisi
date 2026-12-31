-- Local forward-only company credit card and installment support.
-- Requires 202612310001_warranty_lifecycle.sql because that migration first adds warranty projections/RPC changes.
-- Prepared only. DO NOT apply to production. Validate with the isolated staging plan in
-- docs/company-card-staging-validation.md, and apply only after separate release approval.
-- Organization scope and row lock come from the existing workspace RPC. Invoice settlement,
-- card schedule and real bank payments are committed in the same workspace transaction.
BEGIN;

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
    'cashMovements','companyCards','companyCardCharges','companyCardPayments','expenses','fixedAssets','partnerAccounts','partnerExpenses','partnerPayments','expenseCategories','assetCategories'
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
    v_state:=jsonb_set(v_state,'{partnerAccounts}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{partnerExpenses}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{partnerPayments}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{companyCards}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{companyCardCharges}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{companyCardPayments}','[]'::jsonb,true);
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
    when 'companyCards' then array['cash']
    when 'companyCardCharges' then array['cash']
    when 'companyCardPayments' then array['cash']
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
    'partnerAccounts','cash','partnerExpenses','cash','partnerPayments','cash',
    'companyCards','cash','companyCardCharges','cash','companyCardPayments','cash'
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

create or replace function public.rehber_validate_company_card_invariants()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_card jsonb; v_charge jsonb; v_payment jsonb; v_installment jsonb; v_allocation jsonb;
  v_invoice jsonb; v_supplier_payment jsonb; v_id text; v_charge_id text; v_invoice_id text;
  v_total numeric; v_sum numeric; v_count integer; v_status text;
begin
  if jsonb_typeof(coalesce(new.state->'companyCards','[]'::jsonb))<>'array'
    or jsonb_typeof(coalesce(new.state->'companyCardCharges','[]'::jsonb))<>'array'
    or jsonb_typeof(coalesce(new.state->'companyCardPayments','[]'::jsonb))<>'array' then
    raise exception using errcode='22023',message='Şirket kartı kayıt kümeleri JSON dizisi olmalı.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where exists(select 1 from jsonb_object_keys(c.card) k(key) where lower(k.key) in ('number','cardnumber','pan','cvv','cvc','securitycode','password','cardpassword'))) then
    raise exception using errcode='22023',message='Kart numarası, güvenlik kodu ve parola kaydedilemez.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where nullif(c.card->>'id','') is null or nullif(trim(c.card->>'name'),'') is null or nullif(trim(c.card->>'bank'),'') is null or (coalesce(c.card->>'last4','')<>'' and (c.card->>'last4') !~ '^[0-9]{4}$')) then
    raise exception using errcode='22023',message='Şirket kartı kimlik, banka, ad veya son 4 hane geçersiz.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where
    (nullif(c.card->>'creditLimit','') is not null and ((c.card->>'creditLimit') !~ '^[0-9]+([.][0-9]{1,2})?$' or (c.card->>'creditLimit')::numeric<0))
    or (nullif(c.card->>'statementDay','') is not null and ((c.card->>'statementDay') !~ '^[0-9]{1,2}$' or (c.card->>'statementDay')::integer not between 1 and 31))
    or (nullif(c.card->>'paymentDay','') is not null and ((c.card->>'paymentDay') !~ '^[0-9]{1,2}$' or (c.card->>'paymentDay')::integer not between 1 and 31))) then
    raise exception using errcode='22023',message='Şirket kartı limiti veya ekstre/ödeme günü geçersiz.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) group by c.card->>'id' having count(*)>1)
     or exists(select 1 from jsonb_array_elements(new.state->'companyCardCharges') c(charge) group by c.charge->>'id' having count(*)>1)
     or exists(select 1 from jsonb_array_elements(new.state->'companyCardPayments') p(payment) group by p.payment->>'id' having count(*)>1)
     or exists(select 1 from jsonb_array_elements(new.state->'companyCardPayments') p(payment) group by p.payment->>'requestKey' having count(*)>1) then
    raise exception using errcode='23505',message='Şirket kartı, alış veya ödeme kimliği tekrarlanamaz.';
  end if;
  if exists(select 1 from jsonb_array_elements(new.state->'companyCardCharges') c(charge)
    where coalesce(charge->>'status','active')<>'reversed'
    group by charge->>'cardId',lower(trim(charge->>'reference')) having count(*)>1) then
    raise exception using errcode='23505',message='Aynı kartta ekstre işlem referansı bir defa kullanılabilir.';
  end if;

  for v_charge in select value from jsonb_array_elements(new.state->'companyCardCharges') loop
    v_charge_id:=v_charge->>'id';
    if nullif(v_charge_id,'') is null or not exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where c.card->>'id'=v_charge->>'cardId') then
      raise exception using errcode='23503',message='Kartlı alış bir geçerli karta bağlı olmalı.';
    end if;
    if coalesce(v_charge->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(v_charge->>'firstDueDate','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or (v_charge->>'firstDueDate')<(v_charge->>'date')
       or coalesce(v_charge->>'reference','')=''
       or jsonb_typeof(coalesce(v_charge->'invoiceIds','[]'::jsonb))<>'array'
       or jsonb_typeof(coalesce(v_charge->'invoiceAllocations','[]'::jsonb))<>'array'
       or coalesce(v_charge->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_charge->>'amount')::numeric<=0
       or coalesce(v_charge->>'feeAmount','0') !~ '^[0-9]+([.][0-9]{1,2})?$'
       or coalesce(v_charge->>'interestAmount','0') !~ '^[0-9]+([.][0-9]{1,2})?$'
       or coalesce(v_charge->>'installmentCount','') !~ '^[0-9]{1,2}$'
       or (v_charge->>'installmentCount')::integer not between 1 and 36
       or jsonb_typeof(v_charge->'installments') is distinct from 'array' or jsonb_array_length(coalesce(v_charge->'installments','[]'::jsonb))<>(v_charge->>'installmentCount')::integer then
      raise exception using errcode='22023',message='Kartlı alış tutarı veya taksit adedi geçersiz.';
    end if;
    v_total:=round(((v_charge->>'amount')::numeric+coalesce((v_charge->>'feeAmount')::numeric,0)+coalesce((v_charge->>'interestAmount')::numeric,0))*100);v_sum:=0;
    for v_installment in select value from jsonb_array_elements(v_charge->'installments') loop
      if nullif(v_installment->>'id','') is null or coalesce(v_installment->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_installment->>'amount')::numeric<=0 or coalesce(v_installment->>'dueDate','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (v_installment->>'dueDate')<(v_charge->>'date') then raise exception using errcode='22023',message='Kart taksidi tutarı veya vadesi geçersiz.';end if;
      v_sum:=v_sum+round((v_installment->>'amount')::numeric*100);
    end loop;
    if v_sum<>v_total then raise exception using errcode='22023',message='Taksit toplamı kart tutarı, masraf ve faize eşit olmalı.';end if;
    if exists(select 1 from jsonb_array_elements(v_charge->'installments') i(inst) group by i.inst->>'id' having count(*)>1) then raise exception using errcode='23505',message='Taksit kimliği tekrarlanamaz.';end if;
    if coalesce(v_charge->>'status','active')<>'reversed' and exists(
      select 1 from jsonb_array_elements(coalesce(v_charge->'invoiceIds',case when nullif(v_charge->>'invoiceId','') is null then '[]'::jsonb else jsonb_build_array(v_charge->>'invoiceId') end)) ids(invoice_id)
      join jsonb_array_elements(new.state->'companyCardCharges') other(charge) on other.charge->>'id'<>v_charge_id and coalesce(other.charge->>'status','active')<>'reversed'
      where nullif(ids.invoice_id#>>'{}','') is not null and coalesce(other.charge->'invoiceIds',case when nullif(other.charge->>'invoiceId','') is null then '[]'::jsonb else jsonb_build_array(other.charge->>'invoiceId') end) @> jsonb_build_array(ids.invoice_id#>>'{}')
    ) then raise exception using errcode='23505',message='Bir alış faturası birden fazla aktif kart işlemine bağlanamaz.';end if;

    if jsonb_array_length(coalesce(v_charge->'invoiceIds','[]'::jsonb))>0 then
      v_sum:=0;
      if (select count(*) from jsonb_array_elements(v_charge->'invoiceIds')) <>
         (select count(distinct value#>>'{}') from jsonb_array_elements(v_charge->'invoiceIds')) then
        raise exception using errcode='23505',message='Bir fatura aynı kart işlemine iki kez bağlanamaz.';
      end if;
      if (select count(*) from jsonb_array_elements(v_charge->'invoiceAllocations'))<>jsonb_array_length(v_charge->'invoiceIds') then raise exception using errcode='23514',message='Her bağlı alış faturası için tam bir dağıtım satırı olmalı.';end if;
      for v_allocation in select value from jsonb_array_elements(coalesce(v_charge->'invoiceAllocations','[]'::jsonb)) loop
        v_invoice_id:=v_allocation->>'invoiceId';v_invoice:=null;v_supplier_payment:=null;
        if nullif(v_invoice_id,'') is null or coalesce(v_allocation->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_allocation->>'amount')::numeric<=0 or not (v_charge->'invoiceIds' @> jsonb_build_array(v_invoice_id)) then raise exception using errcode='22023',message='Fatura eşleştirme tutarı geçersiz.';end if;
        select value into v_invoice from jsonb_array_elements(coalesce(new.state->'purchaseInvoices','[]'::jsonb)) where value->>'id'=v_invoice_id limit 1;
        if v_invoice is null or v_invoice->>'supplierId' is distinct from v_charge->>'supplierId' then raise exception using errcode='23503',message='Kartlı alış faturası aynı tedarikçiye ve çalışma alanına bağlı olmalı.';end if;
        v_total:=round(coalesce((v_invoice->'totals'->>'total')::numeric,0))-round(coalesce((select sum((difference->>'totalAmount')::numeric) from jsonb_array_elements(coalesce(v_invoice->'priceDifferences','[]'::jsonb)) difference where coalesce(difference->>'status','')<>'reversed' and difference->>'settlementMode'='invoice_cost_reduction'),0)*100);
        if round((v_allocation->>'amount')::numeric*100)>v_total or (v_invoice->>'payment'='paid' and round((v_allocation->>'amount')::numeric*100)<>v_total) then raise exception using errcode='23514',message='Kartlı fatura eşleştirmesi fatura kalan tutarıyla uyuşmuyor.';end if;
        select value into v_supplier_payment from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) where value->>'companyCardChargeId'=v_charge_id and value->>'invoiceId'=v_invoice_id limit 1;
        select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) where value->>'companyCardChargeId'=v_charge_id and value->>'invoiceId'=v_invoice_id;
        if v_supplier_payment is null or v_supplier_payment->>'supplierId' is distinct from v_charge->>'supplierId' or round((v_supplier_payment->>'amount')::numeric*100)<>round((v_allocation->>'amount')::numeric*100)
           or v_count<>1
           or exists(select 1 from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) other(payment) where other.payment->>'invoiceId'=v_invoice_id and other.payment->>'companyCardChargeId' is distinct from v_charge_id) then raise exception using errcode='23514',message='Kartlı alış faturası için tekil tedarikçi ödeme eşleştirmesi eksik veya çift.';end if;
        if exists(select 1 from jsonb_array_elements(coalesce(new.state->'cashMovements','[]'::jsonb)) m(move) where m.move->>'sourceType'='supplier_payment' and m.move->>'sourceId'=v_supplier_payment->>'id') then raise exception using errcode='23514',message='Kartla ödenen faturaya banka çıkışı ayrıca yazılamaz.';end if;
        v_sum:=v_sum+round((v_allocation->>'amount')::numeric*100);
      end loop;
      if v_sum<>round((v_charge->>'amount')::numeric*100) then raise exception using errcode='23514',message='Fatura ödeme dağılımı kart ana tutarına eşit olmalı.';end if;
    elsif exists(select 1 from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) p(payment) where p.payment->>'companyCardChargeId'=v_charge_id) then raise exception using errcode='23514',message='Faturasız kartlı alışa tedarikçi ödeme bağlantısı eklenemez.';end if;
  end loop;

  for v_payment in select value from jsonb_array_elements(new.state->'companyCardPayments') loop
    if nullif(v_payment->>'id','') is null or nullif(v_payment->>'requestKey','') is null
       or coalesce(v_payment->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(v_payment->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_payment->>'amount')::numeric<=0
       or not exists(select 1 from jsonb_array_elements(new.state->'companyCards') c(card) where c.card->>'id'=v_payment->>'cardId') then raise exception using errcode='22023',message='Kart taksit ödemesi kimliği, anahtarı, kartı veya tutarı geçersiz.';end if;
    if exists(select 1 from jsonb_array_elements(coalesce(v_payment->'allocations','[]'::jsonb)) a(allocation) group by a.allocation->>'installmentId' having count(*)>1) then raise exception using errcode='23505',message='Bir kart ödemesinde aynı taksit iki kez yazılamaz.';end if;
    if not exists(select 1 from jsonb_array_elements(coalesce(new.state->'cashAccounts','[]'::jsonb)) a(account) where a.account->>'id'=v_payment->>'accountId' and lower(a.account->>'kind')='banka' and a.account->>'active' is distinct from 'false') then raise exception using errcode='23503',message='Kart ödemesi aktif banka hesabına bağlı olmalı.';end if;
    v_sum:=0;
    for v_allocation in select value from jsonb_array_elements(coalesce(v_payment->'allocations','[]'::jsonb)) loop
      if coalesce(v_allocation->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$' or (v_allocation->>'amount')::numeric<=0 then raise exception using errcode='22023',message='Kart taksit ödeme dağılımı geçersiz.';end if;
      v_installment:=null;v_charge:=null;
      select i.inst,c.charge into v_installment,v_charge from jsonb_array_elements(new.state->'companyCardCharges') c(charge) cross join lateral jsonb_array_elements(c.charge->'installments') i(inst) where i.inst->>'id'=v_allocation->>'installmentId' and c.charge->>'cardId'=v_payment->>'cardId' and coalesce(c.charge->>'status','active')<>'reversed' limit 1;
      if v_installment is null then raise exception using errcode='23503',message='Ödeme taksidi bu karta bağlı değil.';end if;
      if (v_payment->>'date')<(v_charge->>'date') then raise exception using errcode='23514',message='Kart taksidi banka ödeme tarihi kart alışından önce olamaz.';end if;
      v_sum:=v_sum+round((v_allocation->>'amount')::numeric*100);
    end loop;
    if v_sum<>round((v_payment->>'amount')::numeric*100) then raise exception using errcode='23514',message='Kart taksit dağılımı ödeme toplamına eşit olmalı.';end if;
    v_status:=coalesce(v_payment->>'status','active');
    select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'cashMovements','[]'::jsonb)) m(move) where m.move->>'sourceType'='company_card_payment' and m.move->>'sourceId'=v_payment->>'id' and m.move->>'direction'='out' and round((m.move->>'amount')::numeric*100)=round((v_payment->>'amount')::numeric*100) and m.move->>'accountId'=v_payment->>'accountId';
    if v_count<>1 then raise exception using errcode='23514',message='Her kart ödemesinde bir eş tutarlı banka çıkışı olmalı.';end if;
    select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'cashMovements','[]'::jsonb)) m(move) where m.move->>'sourceType'='company_card_payment_reversal' and m.move->>'sourceId'=v_payment->>'id' and m.move->>'direction'='in' and round((m.move->>'amount')::numeric*100)=round((v_payment->>'amount')::numeric*100) and m.move->>'accountId'=v_payment->>'accountId';
    if (v_status='reversed' and v_count<>1) or (v_status<>'reversed' and v_count<>0) then raise exception using errcode='23514',message='Kart ödeme geri alma ile banka ters hareketi eşleşmeli.';end if;
  end loop;

  for v_charge in select value from jsonb_array_elements(new.state->'companyCardCharges') where coalesce(value->>'status','active')<>'reversed' loop
    for v_installment in select value from jsonb_array_elements(v_charge->'installments') loop
      v_id:=v_installment->>'id';v_total:=round((v_installment->>'amount')::numeric*100);v_sum:=0;
      for v_payment in select value from jsonb_array_elements(new.state->'companyCardPayments') where coalesce(value->>'status','active')<>'reversed' loop
        for v_allocation in select value from jsonb_array_elements(coalesce(v_payment->'allocations','[]'::jsonb)) where value->>'installmentId'=v_id loop v_sum:=v_sum+round((v_allocation->>'amount')::numeric*100);end loop;
      end loop;
      if v_sum>v_total then raise exception using errcode='23514',message='Taksit ödemeleri kalan taksit tutarını aşamaz.';end if;
    end loop;
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_rehber_company_card_invariants on public.rehber_workspace_state;
create trigger trg_rehber_company_card_invariants before insert or update on public.rehber_workspace_state for each row execute function public.rehber_validate_company_card_invariants();
revoke all on function public.rehber_validate_company_card_invariants() from public,anon,authenticated;

COMMIT;
