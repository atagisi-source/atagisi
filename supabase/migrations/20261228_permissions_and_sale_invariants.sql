-- Forward-only permission projection and sale integrity hardening.
-- Do not apply to production until run against an isolated Supabase staging project.
begin;

create or replace function public.rehber_permission_view(p_state jsonb, p_permissions jsonb, p_role public.member_role)
returns jsonb
language plpgsql immutable security definer set search_path = ''
as $$
declare v_state jsonb := coalesce(p_state, '{}'::jsonb);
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
  v_old_status text;
  v_serial text;
  v_duplicate_count integer;
  v_old_state jsonb := '{}'::jsonb;
begin
  if tg_op='UPDATE' then v_old_state:=coalesce(old.state,'{}'::jsonb);end if;
  for v_sale in select value from jsonb_array_elements(case when jsonb_typeof(new.state->'sales')='array' then new.state->'sales' else '[]'::jsonb end) loop
    v_item_id:=nullif(v_sale->>'itemId','');
    if v_item_id is null then continue; end if;
    v_sale_id:=nullif(v_sale->>'id','');
    if v_sale_id is null then raise exception using errcode='23514',message='Satış kaydı için işlem kimliği gerekli.'; end if;
    if not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(v_old_state->'sales')='array' then v_old_state->'sales' else '[]'::jsonb end) prior where prior->>'id'=v_sale_id) then
      select value into v_item from jsonb_array_elements(case when jsonb_typeof(new.state->'items')='array' then new.state->'items' else '[]'::jsonb end) where value->>'id'=v_item_id limit 1;
      if v_item is null or v_item->>'status'<>'sold' then raise exception using errcode='23514',message='Yeni satış, stoğu satıldı durumuna geçen bir seriyle eşleşmeli.'; end if;
      select count(*) into v_sale_count from jsonb_array_elements(case when jsonb_typeof(new.state->'sales')='array' then new.state->'sales' else '[]'::jsonb end) sale_row where sale_row->>'itemId'=v_item_id;
      if v_sale_count<>1 then raise exception using errcode='23505',message='Bir seri numarası yalnız bir etkin satışta bulunabilir.'; end if;
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(case when jsonb_typeof(new.state->'items')='array' then new.state->'items' else '[]'::jsonb end) loop
    if v_item->>'status'<>'sold' then continue; end if;
    v_item_id:=v_item->>'id';v_serial:=nullif(v_item->>'serial','');
    select coalesce((select prior->>'status' from jsonb_array_elements(case when jsonb_typeof(v_old_state->'items')='array' then v_old_state->'items' else '[]'::jsonb end) prior where prior->>'id'=v_item_id limit 1),'') into v_old_status;
    if v_old_status='sold' then continue; end if;
    select count(*) into v_sale_count from jsonb_array_elements(case when jsonb_typeof(new.state->'sales')='array' then new.state->'sales' else '[]'::jsonb end) sale where sale->>'itemId'=v_item_id;
    if v_sale_count<>1 then raise exception using errcode='23514',message='Stoğa alınan seri için aynı işlemde tek satış kaydı bulunmalı.'; end if;
    if v_serial is not null then
      select count(*) into v_duplicate_count from jsonb_array_elements(case when jsonb_typeof(new.state->'items')='array' then new.state->'items' else '[]'::jsonb end) other_item where upper(pg_catalog.btrim(coalesce(other_item->>'serial','')))=upper(pg_catalog.btrim(v_serial)) and other_item->>'status'='sold';
      if v_duplicate_count<>1 then raise exception using errcode='23505',message='Satılmış seri numarası stokta birden fazla kez bulunamaz.'; end if;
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
