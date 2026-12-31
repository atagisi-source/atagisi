-- Invoice payment-source reconciliation and internal department allocation.
-- Forward-only, prepared locally. It depends on the warranty and company-card migrations.
-- Validate only in an isolated staging workspace; do not apply this file to production without a separate release decision.
-- No backfill: existing invoices, payments, cash movements, supplier balances and department income remain unchanged.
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
    'supplierPayments','purchaseInvoiceFunding','pendingPurchases','purchaseInvoices','scrapBatteries','scrapDeposits','scrapMovements','supplierCredits',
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
  if not coalesce((p_permissions->>'cash.view')::boolean,false)
      or not coalesce((p_permissions->>'inventory.view')::boolean,false)
      or not coalesce((p_permissions->>'suppliers.view')::boolean,false) then
    v_state:=jsonb_set(v_state,'{purchaseInvoiceFunding}','[]'::jsonb,true);
  elsif not coalesce((p_permissions->>'customers.view')::boolean,false) then
    select jsonb_set(v_state,'{purchaseInvoiceFunding}',coalesce(jsonb_agg(row_data.value),'[]'::jsonb),true) into v_state
    from jsonb_array_elements(coalesce(v_state->'purchaseInvoiceFunding','[]'::jsonb)) row_data(value)
    where row_data.value->>'sourceType'<>'customer_payment';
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
  if p_key='purchaseInvoiceFunding' then
    if p_operation='create'
       and public.rehber_can_write_operation(p_role,p_permissions,'inventory','edit')
       and public.rehber_can_write_operation(p_role,p_permissions,'suppliers','create')
       and public.rehber_can_write_operation(p_role,p_permissions,'cash','create')
       and (coalesce(p_new_row->>'sourceType','')<>'customer_payment' or coalesce((p_permissions->'customers.view')='true'::jsonb,false)) then return true; end if;
    if p_operation='edit'
       and p_old_row->>'status'='active' and p_new_row->>'status'='reversed'
       and (p_old_row-'status'-'reversedAt'-'reversedBy'-'reversalReason'-'reversalId'-'reversedSupplierPaymentSnapshot')
           is not distinct from (p_new_row-'status'-'reversedAt'-'reversedBy'-'reversalReason'-'reversalId'-'reversedSupplierPaymentSnapshot')
       and nullif(btrim(p_new_row->>'reversalReason'),'') is not null
       and public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo')
       and public.rehber_can_write_operation(p_role,p_permissions,'suppliers','undo')
       and public.rehber_can_write_operation(p_role,p_permissions,'cash','undo')
       and (coalesce(p_old_row->>'postedSupplierPayment','false')<>'true' or exists(
         select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'supplierPayments')='array' then p_old_state->'supplierPayments' else '[]'::jsonb end) old_payment(value)
         where old_payment.value->>'id'=p_old_row->>'linkedSupplierPaymentId'
           and old_payment.value->>'fundingId'=p_old_row->>'id'
           and p_new_row->'reversedSupplierPaymentSnapshot'=old_payment.value
       )) then return true; end if;
    return false;
  end if;
  if p_key='supplierPayments' and p_operation='create'
      and p_new_row->>'paymentMethod' in ('invoice_funding_customer','invoice_funding_personal')
      and public.rehber_can_write_operation(p_role,p_permissions,'inventory','edit')
      and public.rehber_can_write_operation(p_role,p_permissions,'suppliers','create')
      and public.rehber_can_write_operation(p_role,p_permissions,'cash','create')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'purchaseInvoiceFunding')='array' then p_new_state->'purchaseInvoiceFunding' else '[]'::jsonb end) funding(value)
        where funding.value->>'id'=p_new_row->>'fundingId' and funding.value->>'status'='active'
          and funding.value->>'postedSupplierPayment'='true' and funding.value->>'linkedSupplierPaymentId'=p_new_row->>'id'
          and funding.value->>'invoiceId'=p_new_row->>'invoiceId' and funding.value->>'supplierId'=p_new_row->>'supplierId'
          and round((p_new_row->>'amount')::numeric*100)=(funding.value->>'amountCents')::numeric
          and ((p_new_row->>'paymentMethod'='invoice_funding_customer' and funding.value->>'sourceType'='customer_payment')
            or (p_new_row->>'paymentMethod'='invoice_funding_personal' and funding.value->>'sourceType'='personal_funding')))
      and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'cashMovements')='array' then p_new_state->'cashMovements' else '[]'::jsonb end) movement(value)
        where movement.value->>'sourceType'='supplier_payment' and movement.value->>'sourceId'=p_new_row->>'id') then return true;
  end if;
  if p_key='supplierPayments' and p_operation='undo' and p_new_row is null
      and coalesce(p_old_row->>'paymentMethod','') in ('invoice_funding_customer','invoice_funding_personal')
      and public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo')
      and public.rehber_can_write_operation(p_role,p_permissions,'suppliers','undo')
      and public.rehber_can_write_operation(p_role,p_permissions,'cash','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'purchaseInvoiceFunding')='array' then p_old_state->'purchaseInvoiceFunding' else '[]'::jsonb end) old_funding(value),
        jsonb_array_elements(case when jsonb_typeof(p_new_state->'purchaseInvoiceFunding')='array' then p_new_state->'purchaseInvoiceFunding' else '[]'::jsonb end) new_funding(value)
        where old_funding.value->>'id'=p_old_row->>'fundingId' and old_funding.value->>'status'='active'
          and new_funding.value->>'id'=old_funding.value->>'id' and new_funding.value->>'status'='reversed'
          and new_funding.value->>'linkedSupplierPaymentId'=p_old_row->>'id') then return true;
  end if;
  if p_key='supplierPayments' and p_operation='edit'
      and (p_old_row-'invoiceAllocations') is not distinct from (p_new_row-'invoiceAllocations')
      and jsonb_array_length(coalesce(p_new_row->'invoiceAllocations','[]'::jsonb))=jsonb_array_length(coalesce(p_old_row->'invoiceAllocations','[]'::jsonb))+1
      and public.rehber_can_write_operation(p_role,p_permissions,'inventory','edit')
      and public.rehber_can_write_operation(p_role,p_permissions,'suppliers','create')
      and public.rehber_can_write_operation(p_role,p_permissions,'cash','create')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_row->'invoiceAllocations')='array' then p_new_row->'invoiceAllocations' else '[]'::jsonb end) new_allocation(value),
        jsonb_array_elements(case when jsonb_typeof(p_new_state->'purchaseInvoiceFunding')='array' then p_new_state->'purchaseInvoiceFunding' else '[]'::jsonb end) funding(value)
        where funding.value->>'sourceType'='supplier_payment' and funding.value->>'status'='active'
          and funding.value->>'linkedSupplierPaymentId'=p_old_row->>'id' and new_allocation.value->>'fundingId'=funding.value->>'id'
          and new_allocation.value->>'invoiceId'=funding.value->>'invoiceId'
          and round((new_allocation.value->>'amount')::numeric*100)=(funding.value->>'amountCents')::numeric
          and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_row->'invoiceAllocations')='array' then p_old_row->'invoiceAllocations' else '[]'::jsonb end) old_allocation(value)
            where old_allocation.value->>'fundingId'=funding.value->>'id'))
      and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_row->'invoiceAllocations')='array' then p_old_row->'invoiceAllocations' else '[]'::jsonb end) old_allocation(value)
        where not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_row->'invoiceAllocations')='array' then p_new_row->'invoiceAllocations' else '[]'::jsonb end) new_allocation(value) where new_allocation.value=old_allocation.value)) then return true;
  end if;
  if p_key='supplierPayments' and p_operation='edit'
      and (p_old_row-'invoiceAllocations') is not distinct from (p_new_row-'invoiceAllocations')
      and jsonb_array_length(coalesce(p_old_row->'invoiceAllocations','[]'::jsonb))=jsonb_array_length(coalesce(p_new_row->'invoiceAllocations','[]'::jsonb))+1
      and public.rehber_can_write_operation(p_role,p_permissions,'inventory','undo')
      and public.rehber_can_write_operation(p_role,p_permissions,'suppliers','undo')
      and public.rehber_can_write_operation(p_role,p_permissions,'cash','undo')
      and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_row->'invoiceAllocations')='array' then p_old_row->'invoiceAllocations' else '[]'::jsonb end) old_allocation(value),
        jsonb_array_elements(case when jsonb_typeof(p_old_state->'purchaseInvoiceFunding')='array' then p_old_state->'purchaseInvoiceFunding' else '[]'::jsonb end) old_funding(value),
        jsonb_array_elements(case when jsonb_typeof(p_new_state->'purchaseInvoiceFunding')='array' then p_new_state->'purchaseInvoiceFunding' else '[]'::jsonb end) new_funding(value)
        where old_allocation.value->>'fundingId'=old_funding.value->>'id' and old_funding.value->>'sourceType'='supplier_payment'
          and old_funding.value->>'status'='active' and new_funding.value->>'id'=old_funding.value->>'id' and new_funding.value->>'status'='reversed'
          and new_funding.value->>'linkedSupplierPaymentId'=p_old_row->>'id'
          and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_row->'invoiceAllocations')='array' then p_new_row->'invoiceAllocations' else '[]'::jsonb end) new_allocation(value) where new_allocation.value=old_allocation.value))
      and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_row->'invoiceAllocations')='array' then p_new_row->'invoiceAllocations' else '[]'::jsonb end) new_allocation(value)
        where not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_row->'invoiceAllocations')='array' then p_old_row->'invoiceAllocations' else '[]'::jsonb end) old_allocation(value) where old_allocation.value=new_allocation.value)) then return true;
  end if;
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
    when 'purchaseInvoiceFunding' then array['inventory','suppliers','cash']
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
    'supplierPayments','suppliers','purchaseInvoiceFunding','inventory,suppliers,cash','supplierCredits','suppliers,scrap','vehicles','vehicles','services','services',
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
    if v_key='purchaseInvoiceFunding' then v_visible:=v_visible and coalesce((v_permissions->'customers.view')='true'::jsonb,false); end if;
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

create or replace function public.rehber_validate_invoice_funding_invariants()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_row jsonb; v_invoice jsonb; v_payment jsonb; v_partner jsonb; v_alloc jsonb;
  v_id text; v_invoice_id text; v_source_total numeric; v_invoice_total numeric; v_amount numeric;
  v_count integer; v_payment_id text; v_request text; v_row_status text;
begin
  if jsonb_typeof(coalesce(new.state->'purchaseInvoiceFunding','[]'::jsonb))<>'array' then raise exception using errcode='22023',message='Fatura kaynak eşleştirmeleri liste olmalı.'; end if;
  if exists(select 1 from jsonb_array_elements(new.state->'purchaseInvoiceFunding') item(value) group by item.value->>'id' having nullif(item.value->>'id','') is null or count(*)<>1) then raise exception using errcode='23505',message='Fatura kaynak eşleştirme kimliği boş veya yineleniyor.'; end if;
  if exists(select 1 from jsonb_array_elements(new.state->'purchaseInvoiceFunding') item(value) where nullif(item.value->>'requestKey','') is not null group by item.value->>'requestKey' having count(*)>1) then raise exception using errcode='23505',message='Fatura kaynak tekil işlem anahtarı yineleniyor.'; end if;
  for v_row in select value from jsonb_array_elements(new.state->'purchaseInvoiceFunding') loop
    v_row_status:=coalesce(v_row->>'status','active');v_id:=v_row->>'id';v_invoice_id:=v_row->>'invoiceId';v_payment_id:=v_row->>'linkedSupplierPaymentId';
    if v_row_status not in ('active','reversed') or nullif(v_row->>'reversalReason','') is not null and v_row_status<>'reversed'
       or coalesce(v_row->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(v_row->>'amountCents','') !~ '^[0-9]+$' or (v_row->>'amountCents')::numeric<=0
       or round((v_row->>'amount')::numeric*100)<>(v_row->>'amountCents')::numeric then raise exception using errcode='22023',message='Fatura kaynak türü, tutarı, tarihi veya durumu geçersiz.'; end if;
    perform (v_row->>'date')::date;
    select value into v_invoice from jsonb_array_elements(coalesce(new.state->'purchaseInvoices','[]'::jsonb)) where value->>'id'=v_invoice_id limit 1;
    if v_invoice is null or v_invoice->>'supplierId' is distinct from v_row->>'supplierId' then raise exception using errcode='23503',message='Fatura kaynak eşleştirmesi aynı tedarikçinin mevcut faturasına bağlı olmalı.'; end if;
    if v_row_status='active' and v_invoice->>'payment'='credit' and v_row->>'sourceType' in ('customer_payment','personal_funding') and coalesce(v_row->>'postedSupplierPayment','false')<>'true' then raise exception using errcode='23514',message='Vadeli faturada doğrulanmış müşteri veya şahsi finansman tedarikçi ödeme kaydıyla eşleşmeli.'; end if;
    if v_row->>'sourceType'='customer_payment' then
      select value into v_payment from jsonb_array_elements(coalesce(new.state->'payments','[]'::jsonb)) where value->>'id'=v_row->>'linkedPaymentId' and value->>'type'='collection' limit 1;
      if v_payment is null or (nullif(v_row->>'customerId','') is not null and v_payment->>'customerId' is distinct from v_row->>'customerId') then raise exception using errcode='23503',message='Fatura kaynağı aynı mevcut müşteri tahsilatına bağlı olmalı.'; end if;
      if nullif(v_payment->>'date','') is not null and v_payment->>'date' is distinct from v_row->>'date' then raise exception using errcode='23514',message='Bağlı müşteri tahsilatının kayıtlı tarihi kullanılmalı.'; end if;
      if v_row_status='active' and v_row->>'postedSupplierPayment'='true' then
        select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) p(value) where p.value->>'id'=v_payment_id and p.value->>'fundingId'=v_id and p.value->>'invoiceId'=v_invoice_id and p.value->>'supplierId'=v_row->>'supplierId' and round((p.value->>'amount')::numeric*100)=(v_row->>'amountCents')::numeric and p.value->>'paymentMethod'='invoice_funding_customer';
        if v_count<>1 then raise exception using errcode='23514',message='Doğrulanmış müşteri kaynağı tedarikçi mahsup kaydıyla bire bir eşleşmeli.'; end if;
      end if;
    elsif v_row->>'sourceType'='personal_funding' then
      select value into v_partner from jsonb_array_elements(coalesce(new.state->'partnerAccounts','[]'::jsonb)) where value->>'id'=v_row->>'partnerId' limit 1;
      if v_partner is null then raise exception using errcode='23503',message='Kişisel finansman mevcut şahsi ödeme carisine bağlı olmalı.'; end if;
      if v_row_status='active' and v_row->>'postedSupplierPayment'='true' then
        select count(*) into v_count from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) p(value) where p.value->>'id'=v_payment_id and p.value->>'fundingId'=v_id and p.value->>'invoiceId'=v_invoice_id and p.value->>'supplierId'=v_row->>'supplierId' and round((p.value->>'amount')::numeric*100)=(v_row->>'amountCents')::numeric and p.value->>'paymentMethod'='invoice_funding_personal';
        if v_count<>1 then raise exception using errcode='23514',message='Doğrulanmış kişisel finansman tedarikçi mahsup kaydıyla bire bir eşleşmeli.'; end if;
      end if;
    elsif v_row->>'sourceType'='supplier_payment' then
      select value into v_payment from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) where value->>'id'=v_payment_id and value->>'supplierId'=v_row->>'supplierId' limit 1;
      if v_payment is null then raise exception using errcode='23503',message='Fatura kaynak eşleştirmesi mevcut aynı tedarikçinin ödemesine bağlı olmalı.'; end if;
      if nullif(v_payment->>'date','') is not null and v_payment->>'date' is distinct from v_row->>'date' then raise exception using errcode='23514',message='Bağlı tedarikçi ödemesinin kayıtlı tarihi kullanılmalı.'; end if;
      if v_row_status='active' and not exists(select 1 from jsonb_array_elements(coalesce(v_payment->'invoiceAllocations','[]'::jsonb)) allocation(value) where allocation.value->>'fundingId'=v_id and allocation.value->>'invoiceId'=v_invoice_id and round((allocation.value->>'amount')::numeric*100)=(v_row->>'amountCents')::numeric) then raise exception using errcode='23514',message='Mevcut tedarikçi ödeme bağlantısının dağılım kanıtı eksik.'; end if;
      if v_row_status='reversed' and exists(select 1 from jsonb_array_elements(coalesce(v_payment->'invoiceAllocations','[]'::jsonb)) allocation(value) where allocation.value->>'fundingId'=v_id) then raise exception using errcode='23514',message='Ters kaydedilen mevcut ödeme bağlantısı hâlâ faturaya dağıtılmış.'; end if;
    elsif v_row->>'sourceType'='department_pending' then
      if nullif(btrim(v_row->>'department'),'') is null or v_row->>'classificationStatus'<>'pending' or coalesce(v_row->>'postedSupplierPayment','false')='true' or nullif(v_row->>'linkedPaymentId','') is not null or nullif(v_row->>'linkedSupplierPaymentId','') is not null then raise exception using errcode='23514',message='İç bölüm payı dış ödeme, cari veya sınıflandırılmış gelir olarak kaydedilemez.'; end if;
    else raise exception using errcode='22023',message='Desteklenmeyen fatura kaynak türü.';
    end if;
    if v_row_status='reversed' and v_row->>'postedSupplierPayment'='true' then
      if not (v_row->'reversedSupplierPaymentSnapshot'->>'id'=v_payment_id and v_row->'reversedSupplierPaymentSnapshot'->>'fundingId'=v_id and v_row->'reversedSupplierPaymentSnapshot'->>'invoiceId'=v_invoice_id) then raise exception using errcode='23514',message='Ters kaydedilen mahsup için eski ödeme kanıtı korunmalı.'; end if;
    end if;
  end loop;
  if exists(
    select 1
    from (
      select row.value->>'linkedPaymentId' as payment_id,
             sum((row.value->>'amountCents')::numeric) as allocated_cents
      from jsonb_array_elements(coalesce(new.state->'purchaseInvoiceFunding','[]'::jsonb)) row(value)
      where row.value->>'sourceType'='customer_payment' and row.value->>'status'='active'
      group by row.value->>'linkedPaymentId'
    ) allocated
    where allocated.allocated_cents > coalesce((
      select round((payment.value->>'amount')::numeric*100)
      from jsonb_array_elements(coalesce(new.state->'payments','[]'::jsonb)) payment(value)
      where payment.value->>'id'=allocated.payment_id limit 1
    ),0)
  ) then raise exception using errcode='23514',message='Müşteri tahsilatına bağlı kaynaklar tahsilat tutarını aşıyor.'; end if;
  if exists(select 1 from jsonb_array_elements(coalesce(new.state->'purchaseInvoiceFunding','[]'::jsonb)) row(value) where row.value->>'sourceType'='customer_payment' and row.value->>'status'='active' group by row.value->>'invoiceId',row.value->>'linkedPaymentId' having count(*)>1) then raise exception using errcode='23505',message='Aynı müşteri tahsilatı bir faturaya iki kez bağlanamaz.'; end if;
  for v_invoice in select value from jsonb_array_elements(coalesce(new.state->'purchaseInvoices','[]'::jsonb)) loop
    v_invoice_id:=v_invoice->>'id';v_invoice_total:=round(coalesce((v_invoice->'totals'->>'total')::numeric,0))-round(coalesce((select sum((diff.value->>'totalAmount')::numeric) from jsonb_array_elements(coalesce(v_invoice->'priceDifferences','[]'::jsonb)) diff(value) where coalesce(diff.value->>'status','active')<>'reversed' and diff.value->>'settlementMode'='invoice_cost_reduction'),0)*100);v_source_total:=coalesce((select sum((funding.value->>'amountCents')::numeric) from jsonb_array_elements(coalesce(new.state->'purchaseInvoiceFunding','[]'::jsonb)) funding(value) where funding.value->>'invoiceId'=v_invoice_id and coalesce(funding.value->>'status','active')<>'reversed'),0);
    for v_payment in select value from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) loop
      if v_payment->>'invoiceId'=v_invoice_id then
        if nullif(v_payment->>'fundingId','') is null or not exists(select 1 from jsonb_array_elements(coalesce(new.state->'purchaseInvoiceFunding','[]'::jsonb)) funding(value) where funding.value->>'id'=v_payment->>'fundingId' and funding.value->>'status'='active') then v_source_total:=v_source_total+round((coalesce((v_payment->>'amount')::numeric,0)+coalesce((v_payment->>'roundingAdjustment')::numeric,0))*100); end if;
      elsif nullif(v_payment->>'invoiceId','') is null then
        for v_alloc in select value from jsonb_array_elements(coalesce(v_payment->'invoiceAllocations','[]'::jsonb)) where value->>'invoiceId'=v_invoice_id loop
          if nullif(v_alloc->>'fundingId','') is null or not exists(select 1 from jsonb_array_elements(coalesce(new.state->'purchaseInvoiceFunding','[]'::jsonb)) funding(value) where funding.value->>'id'=v_alloc->>'fundingId' and funding.value->>'status'='active') then v_source_total:=v_source_total+round((v_alloc->>'amount')::numeric*100); end if;
        end loop;
      end if;
    end loop;
    if v_source_total>greatest(0,v_invoice_total) then raise exception using errcode='23514',message='Fatura ödeme kaynakları ve tedarikçi dağılımları düzeltilmiş fatura tutarını aşıyor.'; end if;
  end loop;
  for v_payment in select value from jsonb_array_elements(coalesce(new.state->'supplierPayments','[]'::jsonb)) loop
    if nullif(v_payment->>'fundingId','') is not null and v_payment->>'paymentMethod' in ('invoice_funding_customer','invoice_funding_personal') and exists(select 1 from jsonb_array_elements(coalesce(new.state->'cashMovements','[]'::jsonb)) movement(value) where movement.value->>'sourceId'=v_payment->>'id' and movement.value->>'sourceType'='supplier_payment') then raise exception using errcode='23514',message='Fatura kaynak eşleştirmesi için kasa hareketi ikinci kez oluşturulamaz.'; end if;
    if exists(select 1 from jsonb_array_elements(coalesce(v_payment->'invoiceAllocations','[]'::jsonb)) allocation(value) group by allocation.value->>'fundingId' having nullif(allocation.value->>'fundingId','') is not null and count(*)>1) then raise exception using errcode='23505',message='Bir kaynak eşleştirmesi aynı tedarikçi ödemesine iki kez eklenemez.'; end if;
    if round(coalesce((select sum((allocation.value->>'amount')::numeric) from jsonb_array_elements(coalesce(v_payment->'invoiceAllocations','[]'::jsonb)) allocation(value)),0)*100)>round(coalesce((v_payment->>'amount')::numeric,0)*100) then raise exception using errcode='23514',message='Tedarikçi ödeme dağılımları kayıtlı ödeme tutarını aşıyor.'; end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists rehber_invoice_funding_invariants on public.rehber_workspace_state;
create trigger rehber_invoice_funding_invariants before insert or update of state on public.rehber_workspace_state for each row execute function public.rehber_validate_invoice_funding_invariants();

revoke all on function public.rehber_validate_invoice_funding_invariants() from public,anon,authenticated;
revoke all on function public.rehber_permission_view(jsonb,jsonb,public.member_role) from public,anon,authenticated;
revoke all on function public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) from public,anon,authenticated;
revoke all on function public.save_rehber_workspace_state(bigint,jsonb) from public,anon;
grant execute on function public.save_rehber_workspace_state(bigint,jsonb) to authenticated;

COMMIT;
