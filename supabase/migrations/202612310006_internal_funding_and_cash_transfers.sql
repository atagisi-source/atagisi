-- V114: grouped invoice funding allocations and paired company cash transfers.
-- Forward-only local migration draft. No data backfill and no top-level state collections added.
-- Validate in an isolated synthetic staging transaction before any production release.
BEGIN;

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
    if p_operation='edit'
       and p_old_row->>'sourceType'='department_pending'
       and p_old_row->>'status'='active' and p_new_row->>'status'='active'
       and not (p_old_row ? 'departmentClosure') and p_new_row ? 'departmentClosure'
       and (p_old_row-'departmentClosure') is not distinct from (p_new_row-'departmentClosure')
       and jsonb_typeof(p_new_row->'departmentClosure')='object'
       and nullif(btrim(p_new_row->'departmentClosure'->>'reference'),'') is not null
       and coalesce(p_new_row->'departmentClosure'->>'date','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       and pg_input_is_valid(p_new_row->'departmentClosure'->>'date','date')
       and nullif(btrim(p_new_row->'departmentClosure'->>'actor'),'') is not null
       and public.rehber_can_write_operation(p_role,p_permissions,'inventory','edit')
       and public.rehber_can_write_operation(p_role,p_permissions,'suppliers','edit')
       and public.rehber_can_write_operation(p_role,p_permissions,'cash','edit') then return true; end if;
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
  if p_key='cashMovements' and p_operation='create'
      and p_new_row->>'sourceType' in ('cash_transfer','cash_transfer_reversal') then
    if p_new_row->>'sourceType'='cash_transfer'
       and public.rehber_can_write_operation(p_role,p_permissions,'cash','create')
       and public.rehber_can_write_operation(p_role,p_permissions,'cash','edit')
       -- The source row carries toAccountId; the destination row carries fromAccountId.
       -- Resolve the opposite endpoint from the row's side before checking that account.
       and ((p_new_row->>'transferSide'='source' and p_new_row->>'direction'='out' and nullif(p_new_row->>'toAccountId','') is not null)
         or (p_new_row->>'transferSide'='destination' and p_new_row->>'direction'='in' and nullif(p_new_row->>'fromAccountId','') is not null))
       and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'cashAccounts')='array' then p_new_state->'cashAccounts' else '[]'::jsonb end) a(value) where a.value->>'id'=p_new_row->>'accountId' and coalesce(a.value->>'active','true')<>'false')
       and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'cashAccounts')='array' then p_new_state->'cashAccounts' else '[]'::jsonb end) a(value)
         where a.value->>'id'=case when p_new_row->>'transferSide'='source' then p_new_row->>'toAccountId' else p_new_row->>'fromAccountId' end
           and coalesce(a.value->>'active','true')<>'false')
       and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'cashMovements')='array' then p_old_state->'cashMovements' else '[]'::jsonb end) old_move(value) where old_move.value->>'sourceType'='cash_transfer' and old_move.value->>'sourceId'=p_new_row->>'sourceId')
       and (select count(*) from jsonb_array_elements(case when jsonb_typeof(p_new_state->'cashMovements')='array' then p_new_state->'cashMovements' else '[]'::jsonb end) move(value) where move.value->>'sourceType'='cash_transfer' and move.value->>'sourceId'=p_new_row->>'sourceId')=2
       and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_new_state->'cashMovements')='array' then p_new_state->'cashMovements' else '[]'::jsonb end) source(value), jsonb_array_elements(case when jsonb_typeof(p_new_state->'cashMovements')='array' then p_new_state->'cashMovements' else '[]'::jsonb end) destination(value)
         where source.value->>'sourceType'='cash_transfer' and destination.value->>'sourceType'='cash_transfer' and source.value->>'sourceId'=p_new_row->>'sourceId' and destination.value->>'sourceId'=source.value->>'sourceId' and source.value->>'transferSide'='source' and destination.value->>'transferSide'='destination' and source.value->>'direction'='out' and destination.value->>'direction'='in' and source.value->>'accountId'=destination.value->>'fromAccountId' and source.value->>'toAccountId'=destination.value->>'accountId' and source.value->>'transferReference'=destination.value->>'transferReference' and source.value->>'transferRequestKey'=destination.value->>'transferRequestKey' and source.value->>'date'=destination.value->>'date' and round((source.value->>'amount')::numeric*100)=round((destination.value->>'amount')::numeric*100)) then return true; end if;
    if p_new_row->>'sourceType'='cash_transfer_reversal'
       and public.rehber_can_write_operation(p_role,p_permissions,'cash','undo')
       and public.rehber_can_write_operation(p_role,p_permissions,'cash','create')
       and (select count(*) from jsonb_array_elements(case when jsonb_typeof(p_old_state->'cashMovements')='array' then p_old_state->'cashMovements' else '[]'::jsonb end) move(value) where move.value->>'sourceType'='cash_transfer' and move.value->>'sourceId'=p_new_row->>'sourceId')=2
       and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'cashMovements')='array' then p_old_state->'cashMovements' else '[]'::jsonb end) old_move(value) where old_move.value->>'sourceType'='cash_transfer_reversal' and old_move.value->>'sourceId'=p_new_row->>'sourceId')
       and (select count(*) from jsonb_array_elements(case when jsonb_typeof(p_new_state->'cashMovements')='array' then p_new_state->'cashMovements' else '[]'::jsonb end) move(value) where move.value->>'sourceType'='cash_transfer_reversal' and move.value->>'sourceId'=p_new_row->>'sourceId')=2
       and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_old_state->'cashMovements')='array' then p_old_state->'cashMovements' else '[]'::jsonb end) original(value), jsonb_array_elements(case when jsonb_typeof(p_new_state->'cashMovements')='array' then p_new_state->'cashMovements' else '[]'::jsonb end) reversal(value)
         where original.value->>'sourceType'='cash_transfer' and original.value->>'sourceId'=p_new_row->>'sourceId' and original.value->>'transferSide'=reversal.value->>'transferSide' and reversal.value->>'sourceType'='cash_transfer_reversal' and reversal.value->>'sourceId'=original.value->>'sourceId' and reversal.value->>'transferId'=original.value->>'transferId' and reversal.value->>'transferReference'=original.value->>'transferReference' and round((reversal.value->>'amount')::numeric*100)=round((original.value->>'amount')::numeric*100)) then return true; end if;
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

CREATE OR REPLACE FUNCTION public.rehber_validate_internal_funding_and_cash_transfers()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id text; v_source jsonb; v_destination jsonb; v_reverse_source jsonb; v_reverse_destination jsonb;
  v_count integer; v_total numeric; v_allocated numeric; v_batch_count integer;
BEGIN
  IF jsonb_typeof(coalesce(NEW.state->'cashAccounts','[]'::jsonb)) <> 'array'
     OR jsonb_typeof(coalesce(NEW.state->'cashMovements','[]'::jsonb)) <> 'array'
     OR jsonb_typeof(coalesce(NEW.state->'purchaseInvoiceFunding','[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION USING errcode='22023', message='Hesap devri ve fatura kaynakları JSON listesi olmalı.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.state->'purchaseInvoiceFunding') f(value)
    WHERE nullif(f.value->>'batchId','') IS NOT NULL
      AND (nullif(f.value->>'batchReference','') IS NULL OR nullif(f.value->>'batchRequestKey','') IS NULL
        OR coalesce(f.value->>'batchDate','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        OR NOT pg_input_is_valid(f.value->>'batchDate','date')
        OR coalesce(f.value->>'batchTotalCents','') !~ '^[0-9]+$'
        OR coalesce(f.value->>'batchAllocatedCents','') !~ '^[0-9]+$'
        OR coalesce(f.value->>'batchCount','') !~ '^[1-9][0-9]*$'
        OR coalesce(f.value->>'batchIndex','') !~ '^[0-9]+$')
  ) THEN RAISE EXCEPTION USING errcode='22023', message='Toplu fatura kaynak kimliği, tarih veya kuruş alanı geçersiz.'; END IF;

  IF EXISTS (
    SELECT f.value->>'batchId'
    FROM jsonb_array_elements(NEW.state->'purchaseInvoiceFunding') f(value)
    WHERE nullif(f.value->>'batchId','') IS NOT NULL
    GROUP BY f.value->>'batchId'
    HAVING count(*) <> max((f.value->>'batchCount')::integer)
      OR count(DISTINCT f.value->>'batchIndex') <> count(*)
      OR count(DISTINCT f.value->>'invoiceId') <> 1
      OR count(DISTINCT f.value->>'batchReference') <> 1
      OR count(DISTINCT f.value->>'batchRequestKey') <> 1
      OR count(DISTINCT f.value->>'batchDate') <> 1
      OR count(DISTINCT f.value->>'batchTotalCents') <> 1
      OR count(DISTINCT f.value->>'batchAllocatedCents') <> 1
      OR count(DISTINCT f.value->>'status') <> 1
      OR sum(CASE WHEN coalesce(f.value->>'amountCents','') ~ '^[0-9]+$' THEN (f.value->>'amountCents')::numeric ELSE -1 END) <> max((f.value->>'batchAllocatedCents')::numeric)
      OR max((f.value->>'batchAllocatedCents')::numeric) > max((f.value->>'batchTotalCents')::numeric)
  ) THEN RAISE EXCEPTION USING errcode='23514', message='Toplu fatura kaynak payları tek işlem tutarı ve satır sayısıyla eşleşmeli.'; END IF;

  IF EXISTS (
    SELECT lower(btrim(f.value->>'batchReference')) FROM jsonb_array_elements(NEW.state->'purchaseInvoiceFunding') f(value)
    WHERE nullif(f.value->>'batchId','') IS NOT NULL
    GROUP BY lower(btrim(f.value->>'batchReference')) HAVING count(DISTINCT f.value->>'batchId') > 1
  ) OR EXISTS (
    SELECT f.value->>'batchRequestKey' FROM jsonb_array_elements(NEW.state->'purchaseInvoiceFunding') f(value)
    WHERE nullif(f.value->>'batchId','') IS NOT NULL
    GROUP BY f.value->>'batchRequestKey' HAVING count(DISTINCT f.value->>'batchId') > 1
  ) THEN RAISE EXCEPTION USING errcode='23505', message='Toplu fatura işlem referansı veya tekil anahtarı yineleniyor.'; END IF;

  IF EXISTS (
    SELECT f.value->>'batchId', f.value->>'sourceType', CASE WHEN f.value->>'sourceType'='personal_funding' THEN coalesce(f.value->>'partnerId','')||':'||coalesce(f.value->>'sourceReference','') ELSE coalesce(f.value->>'linkedPaymentId',f.value->>'linkedSupplierPaymentId',f.value->>'partnerId',f.value->>'department') END
    FROM jsonb_array_elements(NEW.state->'purchaseInvoiceFunding') f(value)
    WHERE nullif(f.value->>'batchId','') IS NOT NULL AND coalesce(f.value->>'status','active') <> 'reversed'
    GROUP BY f.value->>'batchId', f.value->>'sourceType', CASE WHEN f.value->>'sourceType'='personal_funding' THEN coalesce(f.value->>'partnerId','')||':'||coalesce(f.value->>'sourceReference','') ELSE coalesce(f.value->>'linkedPaymentId',f.value->>'linkedSupplierPaymentId',f.value->>'partnerId',f.value->>'department') END
    HAVING count(*) > 1
  ) THEN RAISE EXCEPTION USING errcode='23505', message='Aynı kaynak toplu fatura işleminde iki kez kullanılamaz.'; END IF;

  IF EXISTS (
    SELECT f.value->>'batchId' FROM jsonb_array_elements(NEW.state->'purchaseInvoiceFunding') f(value)
    WHERE nullif(f.value->>'batchId','') IS NOT NULL AND f.value ? 'departmentClosure'
      AND (f.value->>'sourceType' <> 'department_pending' OR jsonb_typeof(f.value->'departmentClosure') <> 'object'
        OR nullif(btrim(f.value->'departmentClosure'->>'reference'),'') IS NULL
        OR coalesce(f.value->'departmentClosure'->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        OR NOT pg_input_is_valid(f.value->'departmentClosure'->>'date','date')
        OR nullif(btrim(f.value->'departmentClosure'->>'actor'),'') IS NULL)
  ) THEN RAISE EXCEPTION USING errcode='23514', message='İç bölüm kapanış kanıtı geçersiz.'; END IF;

  IF EXISTS (
    SELECT lower(btrim(m.value->>'transferReference')) FROM jsonb_array_elements(NEW.state->'cashMovements') m(value)
    WHERE m.value->>'sourceType'='cash_transfer' GROUP BY lower(btrim(m.value->>'transferReference')) HAVING count(DISTINCT m.value->>'sourceId') > 1
  ) OR EXISTS (
    SELECT m.value->>'transferRequestKey' FROM jsonb_array_elements(NEW.state->'cashMovements') m(value)
    WHERE m.value->>'sourceType'='cash_transfer' GROUP BY m.value->>'transferRequestKey' HAVING count(DISTINCT m.value->>'sourceId') > 1
  ) THEN RAISE EXCEPTION USING errcode='23505', message='Hesap devri işlem referansı veya tekil anahtarı yineleniyor.'; END IF;

  IF EXISTS (
    SELECT m.value->>'transferRequestKey' FROM jsonb_array_elements(NEW.state->'cashMovements') m(value)
    WHERE m.value->>'sourceType'='cash_transfer_reversal' GROUP BY m.value->>'transferRequestKey' HAVING count(DISTINCT m.value->>'sourceId') > 1
  ) THEN RAISE EXCEPTION USING errcode='23505', message='Devir geri alma tekil anahtarı yineleniyor.'; END IF;

  FOR v_id IN SELECT DISTINCT m.value->>'sourceId' FROM jsonb_array_elements(NEW.state->'cashMovements') m(value) WHERE m.value->>'sourceType'='cash_transfer' LOOP
    SELECT value INTO v_source FROM jsonb_array_elements(NEW.state->'cashMovements') WHERE value->>'sourceType'='cash_transfer' AND value->>'sourceId'=v_id AND value->>'transferSide'='source';
    SELECT value INTO v_destination FROM jsonb_array_elements(NEW.state->'cashMovements') WHERE value->>'sourceType'='cash_transfer' AND value->>'sourceId'=v_id AND value->>'transferSide'='destination';
    SELECT count(*) INTO v_count FROM jsonb_array_elements(NEW.state->'cashMovements') WHERE value->>'sourceType'='cash_transfer' AND value->>'sourceId'=v_id;
    IF v_count<>2 OR v_source IS NULL OR v_destination IS NULL
       OR v_source->>'direction'<>'out' OR v_destination->>'direction'<>'in'
       OR nullif(v_source->>'id','') IS NULL OR v_source->>'id'=v_destination->>'id'
       OR v_source->>'accountId'=v_destination->>'accountId'
       OR v_source->>'toAccountId' IS DISTINCT FROM v_destination->>'accountId'
       OR v_destination->>'fromAccountId' IS DISTINCT FROM v_source->>'accountId'
       OR nullif(btrim(v_source->>'transferReference'),'') IS NULL
       OR nullif(btrim(v_source->>'transferRequestKey'),'') IS NULL
       OR v_source->>'transferReference' IS DISTINCT FROM v_destination->>'transferReference'
       OR v_source->>'transferRequestKey' IS DISTINCT FROM v_destination->>'transferRequestKey'
       OR v_source->>'date' IS DISTINCT FROM v_destination->>'date'
       OR coalesce(v_source->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       OR NOT pg_input_is_valid(v_source->>'date','date')
       OR coalesce(v_source->>'amount','') !~ '^[0-9]+([.][0-9]{1,2})?$'
       OR round((v_source->>'amount')::numeric*100)<=0
       OR round((v_source->>'amount')::numeric*100)<>round((v_destination->>'amount')::numeric*100)
       OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.state->'cashAccounts') a(value) WHERE a.value->>'id'=v_source->>'accountId')
       OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.state->'cashAccounts') a(value) WHERE a.value->>'id'=v_destination->>'accountId') THEN
      RAISE EXCEPTION USING errcode='23514', message='Şirket hesap devrinde eşit kaynak/hedef çifti ve geçerli hesaplar zorunlu.';
    END IF;
    SELECT count(*) INTO v_count FROM jsonb_array_elements(NEW.state->'cashMovements') WHERE value->>'sourceType'='cash_transfer_reversal' AND value->>'sourceId'=v_id;
    IF v_count NOT IN (0,2) THEN RAISE EXCEPTION USING errcode='23514', message='Hesap devri geri alma işlemi iki ters hareketten oluşmalı.'; END IF;
    IF v_count=2 THEN
      SELECT value INTO v_reverse_source FROM jsonb_array_elements(NEW.state->'cashMovements') WHERE value->>'sourceType'='cash_transfer_reversal' AND value->>'sourceId'=v_id AND value->>'transferSide'='source';
      SELECT value INTO v_reverse_destination FROM jsonb_array_elements(NEW.state->'cashMovements') WHERE value->>'sourceType'='cash_transfer_reversal' AND value->>'sourceId'=v_id AND value->>'transferSide'='destination';
      IF v_reverse_source IS NULL OR v_reverse_destination IS NULL
        OR v_reverse_source->>'direction'<>'in' OR v_reverse_destination->>'direction'<>'out'
        OR v_reverse_source->>'accountId' IS DISTINCT FROM v_source->>'accountId'
        OR v_reverse_destination->>'accountId' IS DISTINCT FROM v_destination->>'accountId'
        OR round((v_reverse_source->>'amount')::numeric*100)<>round((v_source->>'amount')::numeric*100)
        OR round((v_reverse_destination->>'amount')::numeric*100)<>round((v_source->>'amount')::numeric*100)
        OR v_reverse_source->>'transferRequestKey' IS DISTINCT FROM v_reverse_destination->>'transferRequestKey'
        OR nullif(btrim(v_reverse_source->>'reversalReason'),'') IS NULL
        OR v_reverse_source->>'reversalReason' IS DISTINCT FROM v_reverse_destination->>'reversalReason'
        OR coalesce(v_reverse_source->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        OR NOT pg_input_is_valid(v_reverse_source->>'date','date')
        OR v_reverse_source->>'date' IS DISTINCT FROM v_reverse_destination->>'date' THEN
        RAISE EXCEPTION USING errcode='23514', message='Devir geri alma çifti, özgün hesap ve tutarla eşleşmeli.';
      END IF;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.state->'cashMovements') m(value) WHERE m.value->>'sourceType'='cash_transfer_reversal' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.state->'cashMovements') original(value) WHERE original.value->>'sourceType'='cash_transfer' AND original.value->>'sourceId'=m.value->>'sourceId')) THEN
    RAISE EXCEPTION USING errcode='23503', message='Devir ters hareketi özgün devir kaydına bağlı olmalı.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rehber_internal_funding_cash_transfer_invariants ON public.rehber_workspace_state;
CREATE TRIGGER rehber_internal_funding_cash_transfer_invariants
BEFORE INSERT OR UPDATE OF state ON public.rehber_workspace_state
FOR EACH ROW EXECUTE FUNCTION public.rehber_validate_internal_funding_and_cash_transfers();
REVOKE ALL ON FUNCTION public.rehber_validate_internal_funding_and_cash_transfers() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) FROM PUBLIC, anon, authenticated;
COMMIT;
