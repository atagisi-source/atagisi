-- Forward-only permission projection and sale integrity hardening.
-- Do not apply to production until run against an isolated Supabase staging project.
begin;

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
  if not coalesce((p_permissions->>'customers.view')::boolean,false) then v_state:=jsonb_set(v_state,'{customers}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{payments}','[]'::jsonb,true);end if;
  if not coalesce((p_permissions->>'suppliers.view')::boolean,false) then
    v_state:=jsonb_set(v_state,'{suppliers}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{supplierPayments}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{pendingPurchases}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{purchaseInvoices}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{supplierCredits}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'scrap.view')::boolean,false) then
    v_state:=jsonb_set(v_state,'{scrapBatteries}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{scrapDeposits}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{scrapMovements}','[]'::jsonb,true);v_state:=jsonb_set(v_state,'{scrapPriceLists}','[]'::jsonb,true);
  end if;
  if not coalesce((p_permissions->>'vehicles.view')::boolean,false) then v_state:=jsonb_set(v_state,'{vehicles}','[]'::jsonb,true);end if;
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

create or replace function public.rehber_validate_workspace_sale_invariants()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_sale jsonb;
  v_item jsonb;
  v_item_id text;
  v_sale_id text;
  v_sale_count integer;
  v_item_count integer;
  v_effect_count integer;
  v_old_status text;
  v_serial text;
  v_duplicate_count integer;
  v_old_state jsonb := '{}'::jsonb;
  v_old_sale jsonb;
  v_line jsonb;
  v_payment_amount numeric;
  v_payment_id text;
  v_sale_date text;
  v_warranty_start text;
  v_warranty_end text;
begin
  if tg_op='UPDATE' then v_old_state:=coalesce(old.state,'{}'::jsonb);end if;
  for v_sale in select value from jsonb_array_elements(case when jsonb_typeof(new.state->'sales')='array' then new.state->'sales' else '[]'::jsonb end) loop
    v_item_id:=nullif(v_sale->>'itemId','');
    v_sale_id:=nullif(v_sale->>'id','');
    if v_sale_id is null then
      if exists(select 1 from jsonb_array_elements(case when jsonb_typeof(v_old_state->'sales')='array' then v_old_state->'sales' else '[]'::jsonb end) prior where prior=v_sale) then continue; end if;
      raise exception using errcode='23514',message='Satış kaydı için işlem kimliği gerekli.';
    end if;
    v_old_sale:=null;
    select value into v_old_sale from jsonb_array_elements(case when jsonb_typeof(v_old_state->'sales')='array' then v_old_state->'sales' else '[]'::jsonb end) prior where prior->>'id'=v_sale_id limit 1;
    if v_old_sale is not null and v_old_sale=v_sale then continue; end if;
    if v_item_id is null then raise exception using errcode='23514',message='Satış kaydı bir stok seri numarasıyla eşleşmeli.'; end if;
    select count(*) into v_sale_count from jsonb_array_elements(case when jsonb_typeof(new.state->'sales')='array' then new.state->'sales' else '[]'::jsonb end) sale_row where sale_row->>'id'=v_sale_id;
    if v_sale_count<>1 then raise exception using errcode='23505',message='Satış işlem kimliği yalnız bir kez kullanılabilir.'; end if;
    select count(*) into v_item_count from jsonb_array_elements(case when jsonb_typeof(new.state->'items')='array' then new.state->'items' else '[]'::jsonb end) item_row where item_row->>'id'=v_item_id;
    if v_item_count<>1 then raise exception using errcode='23514',message='Satış kaydı tek bir stok seri numarasıyla eşleşmeli.'; end if;
    v_item:=null;
    select value into v_item from jsonb_array_elements(case when jsonb_typeof(new.state->'items')='array' then new.state->'items' else '[]'::jsonb end) where value->>'id'=v_item_id limit 1;
    if v_old_sale is not null and v_old_sale->>'itemId' is distinct from v_item_id then
      raise exception using errcode='23514',message='Satışın seri numarası değiştirilemez; önce işlemi geri alıp yeni satış açın.';
    end if;
    select count(*) into v_sale_count from jsonb_array_elements(case when jsonb_typeof(new.state->'sales')='array' then new.state->'sales' else '[]'::jsonb end) sale_row where sale_row->>'itemId'=v_item_id;
    if v_sale_count<>1 then raise exception using errcode='23505',message='Bir seri numarası yalnız bir satış kaydında bulunabilir.'; end if;
    if v_old_sale is null and v_item->>'status'<>'sold' then raise exception using errcode='23514',message='Yeni satış, satıldı durumuna geçen bir seriyle eşleşmeli.'; end if;
    if v_old_sale is null then
      select coalesce((select prior->>'status' from jsonb_array_elements(case when jsonb_typeof(v_old_state->'items')='array' then v_old_state->'items' else '[]'::jsonb end) prior where prior->>'id'=v_item_id limit 1),'') into v_old_status;
      if v_old_status='sold' then raise exception using errcode='23505',message='Bu seri daha önce satılmış; tekrar satış kaydı oluşturulamaz.'; end if;
    end if;

    v_sale_date:=coalesce(v_sale->>'date','');v_warranty_start:=coalesce(v_sale->>'warrantyStart','');v_warranty_end:=coalesce(v_sale->>'warrantyEnd','');
    if v_sale_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or v_warranty_start !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or v_warranty_end !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or v_warranty_end<v_warranty_start then
      raise exception using errcode='23514',message='Satış ve garanti tarihleri geçerli olmalı.';
    end if;
    if nullif(v_sale->>'customerId','') is null or not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(new.state->'customers')='array' then new.state->'customers' else '[]'::jsonb end) customer_row where customer_row->>'id'=v_sale->>'customerId') then
      raise exception using errcode='23514',message='Satış müşterisi aynı kayıtta bulunmalı.';
    end if;
    if nullif(v_sale->>'vehicleId','') is not null and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(new.state->'vehicles')='array' then new.state->'vehicles' else '[]'::jsonb end) vehicle_row where vehicle_row->>'id'=v_sale->>'vehicleId' and vehicle_row->>'customerId'=v_sale->>'customerId') then
      raise exception using errcode='23514',message='Satış aracı seçilen müşteriye bağlı olmalı.';
    end if;

    v_payment_amount:=coalesce(nullif(v_sale->>'salePaymentAmount','')::numeric,0);
    if v_payment_amount<0 then raise exception using errcode='23514',message='Satış tahsilat tutarı negatif olamaz.'; end if;
    if v_payment_amount>0 then
      select count(*) into v_effect_count from jsonb_array_elements(case when jsonb_typeof(new.state->'payments')='array' then new.state->'payments' else '[]'::jsonb end) payment_row where payment_row->>'saleId'=v_sale_id;
      if v_effect_count<>1 or not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(new.state->'payments')='array' then new.state->'payments' else '[]'::jsonb end) payment_row where payment_row->>'saleId'=v_sale_id and payment_row->>'customerId'=v_sale->>'customerId' and payment_row->>'type'='collection' and (payment_row->>'amount')::numeric=v_payment_amount) then
        raise exception using errcode='23514',message='Satış tahsilatı, aynı işlemde tek ve eş tutarlı cari ödeme kaydıyla bulunmalı.';
      end if;
      select payment_row->>'id' into v_payment_id from jsonb_array_elements(case when jsonb_typeof(new.state->'payments')='array' then new.state->'payments' else '[]'::jsonb end) payment_row where payment_row->>'saleId'=v_sale_id limit 1;
      if nullif(v_sale->>'saleCashAccountId','') is not null and not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(new.state->'cashMovements')='array' then new.state->'cashMovements' else '[]'::jsonb end) cash_row where cash_row->>'sourceType'='payment' and cash_row->>'sourceId'=v_payment_id and cash_row->>'direction'='in' and cash_row->>'accountId'=v_sale->>'saleCashAccountId' and (cash_row->>'amount')::numeric=v_payment_amount) then
        raise exception using errcode='23514',message='Seçilen kasa/banka hesabı için aynı tahsilat tutarında giriş hareketi bulunmalı.';
      end if;
    end if;
    if v_sale->>'scrapMode'='received' then
      select count(*) into v_effect_count from jsonb_array_elements(case when jsonb_typeof(new.state->'scrapBatteries')='array' then new.state->'scrapBatteries' else '[]'::jsonb end) scrap_row where scrap_row->>'saleId'=v_sale_id;
      if v_effect_count<>1 or not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(new.state->'scrapBatteries')='array' then new.state->'scrapBatteries' else '[]'::jsonb end) scrap_row where scrap_row->>'saleId'=v_sale_id and scrap_row->>'customerId'=v_sale->>'customerId' and (scrap_row->>'customerCredit')::numeric=(v_sale->>'scrapAmount')::numeric) then
        raise exception using errcode='23514',message='Eski akü teslimi, aynı işlemde tek ve eş tutarlı hurda kaydıyla bulunmalı.';
      end if;
    elsif v_sale->>'scrapMode'='deposit' and coalesce(nullif(v_sale->>'scrapAmount','')::numeric,0)>0 then
      select count(*) into v_effect_count from jsonb_array_elements(case when jsonb_typeof(new.state->'scrapDeposits')='array' then new.state->'scrapDeposits' else '[]'::jsonb end) deposit_row where deposit_row->>'saleId'=v_sale_id;
      if v_effect_count<>1 or not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(new.state->'scrapDeposits')='array' then new.state->'scrapDeposits' else '[]'::jsonb end) deposit_row where deposit_row->>'saleId'=v_sale_id and deposit_row->>'customerId'=v_sale->>'customerId' and (deposit_row->>'amount')::numeric=(v_sale->>'scrapAmount')::numeric) then
        raise exception using errcode='23514',message='Depozito, aynı işlemde tek ve eş tutarlı cari kaydıyla bulunmalı.';
      end if;
    end if;
    if v_sale->>'operationType'='onsite' and v_sale->>'scrapMode' in ('received','deposit') then
      select count(*) into v_effect_count from jsonb_array_elements(case when jsonb_typeof(new.state->'services')='array' then new.state->'services' else '[]'::jsonb end) service_row where service_row->>'saleId'=v_sale_id;
      if v_effect_count<>1 or not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(new.state->'services')='array' then new.state->'services' else '[]'::jsonb end) service_row where service_row->>'saleId'=v_sale_id and service_row->>'customerId'=v_sale->>'customerId') then
        raise exception using errcode='23514',message='Yerinde hizmet, aynı satışa bağlı tek cari hizmet kaydıyla bulunmalı.';
      end if;
    end if;

    for v_line in select value from jsonb_array_elements(case when jsonb_typeof(v_sale->'productLines')='array' then v_sale->'productLines' else '[]'::jsonb end) loop
      if coalesce(v_line->>'kind','product')<>'service' then
        select count(*) into v_effect_count from jsonb_array_elements(case when jsonb_typeof(new.state->'inventoryMovements')='array' then new.state->'inventoryMovements' else '[]'::jsonb end) movement_row where movement_row->>'sourceType'='sale' and movement_row->>'sourceId'=v_sale_id and movement_row->>'type'='sale_use' and movement_row->>'productId'=v_line->>'productId' and (movement_row->>'quantity')::numeric=-(v_line->>'quantity')::numeric;
        if v_effect_count<>1 then raise exception using errcode='23514',message='Satıştaki her stok ürünü için aynı işlemde tek ve eş miktarlı stok düşümü bulunmalı.'; end if;
      end if;
    end loop;
  end loop;

  for v_item in select value from jsonb_array_elements(case when jsonb_typeof(new.state->'items')='array' then new.state->'items' else '[]'::jsonb end) loop
    if v_item->>'status'<>'sold' then continue; end if;
    v_item_id:=v_item->>'id';v_serial:=nullif(v_item->>'serial','');
    select coalesce((select prior->>'status' from jsonb_array_elements(case when jsonb_typeof(v_old_state->'items')='array' then v_old_state->'items' else '[]'::jsonb end) prior where prior->>'id'=v_item_id limit 1),'') into v_old_status;
    if v_old_status='sold' then continue; end if;
    select count(*) into v_sale_count from jsonb_array_elements(case when jsonb_typeof(new.state->'sales')='array' then new.state->'sales' else '[]'::jsonb end) sale where sale->>'itemId'=v_item_id;
    if v_sale_count<>1 then raise exception using errcode='23514',message='Stoğa alınan seri için aynı işlemde tek satış kaydı bulunmalı.'; end if;
    if v_serial is not null then
      select count(*) into v_duplicate_count from jsonb_array_elements(case when jsonb_typeof(new.state->'items')='array' then new.state->'items' else '[]'::jsonb end) other_item where pg_catalog.upper(pg_catalog.btrim(coalesce(other_item->>'serial','')))=pg_catalog.upper(pg_catalog.btrim(v_serial));
      if v_duplicate_count<>1 then raise exception using errcode='23505',message='Seri numarası stokta tekil olmalı; eşleşen mükerrer kayıt bulundu.'; end if;
    end if;
  end loop;
  for v_item in select value from jsonb_array_elements(case when jsonb_typeof(new.state->'items')='array' then new.state->'items' else '[]'::jsonb end) loop
    if v_item->>'status'<>'stock' then continue; end if;
    v_item_id:=v_item->>'id';
    select coalesce((select prior->>'status' from jsonb_array_elements(case when jsonb_typeof(v_old_state->'items')='array' then v_old_state->'items' else '[]'::jsonb end) prior where prior->>'id'=v_item_id limit 1),'') into v_old_status;
    if v_old_status='sold' then
      select count(*) into v_sale_count from jsonb_array_elements(case when jsonb_typeof(new.state->'sales')='array' then new.state->'sales' else '[]'::jsonb end) sale_row where sale_row->>'itemId'=v_item_id;
      if v_sale_count<>0 then raise exception using errcode='23514',message='Satış geri alındığında seri stoğa dönerken satış kaydı da aynı işlemde kaldırılmalı.'; end if;
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists rehber_workspace_sale_invariants on public.rehber_workspace_state;
create trigger rehber_workspace_sale_invariants
before insert or update of state on public.rehber_workspace_state
for each row execute function public.rehber_validate_workspace_sale_invariants();

revoke all on function public.rehber_validate_workspace_sale_invariants() from public, anon, authenticated;
commit;
