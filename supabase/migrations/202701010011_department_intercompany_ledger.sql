-- Internal department receivable/offset ledger. Forward-only; no backfill or live transaction is included.
-- Access is opt-in per custom staff member. Existing roles and workspaces remain unchanged by default.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER FUNCTION public.rehber_effective_permissions(public.member_role,jsonb) RENAME TO rehber_effective_permissions_v129;
CREATE FUNCTION public.rehber_effective_permissions(p_role public.member_role,p_overrides jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_base jsonb:=public.rehber_effective_permissions_v129(p_role,p_overrides);
  v_view boolean; v_create boolean; v_edit boolean; v_undo boolean;
BEGIN
  IF p_role='admin' THEN
    RETURN v_base||jsonb_build_object('cash.departmentLedger.view',true,'cash.departmentLedger.create',true,'cash.departmentLedger.edit',true,'cash.departmentLedger.undo',true);
  END IF;
  v_view:=coalesce((p_overrides->'cash.departmentLedger.view')='true'::jsonb,false)
    AND coalesce((v_base->'cash.view')='true'::jsonb,false);
  v_create:=v_view AND coalesce((p_overrides->'cash.departmentLedger.create')='true'::jsonb,false)
    AND coalesce((v_base->'cash.create')='true'::jsonb,false);
  v_edit:=v_view AND coalesce((p_overrides->'cash.departmentLedger.edit')='true'::jsonb,false)
    AND coalesce((v_base->'cash.edit')='true'::jsonb,false);
  v_undo:=v_view AND coalesce((p_overrides->'cash.departmentLedger.undo')='true'::jsonb,false)
    AND coalesce((v_base->'cash.undo')='true'::jsonb,false) AND coalesce((v_base->'cash.create')='true'::jsonb,false);
  RETURN v_base||jsonb_build_object('cash.departmentLedger.view',v_view,'cash.departmentLedger.create',v_create,'cash.departmentLedger.edit',v_edit,'cash.departmentLedger.undo',v_undo);
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_effective_permissions(public.member_role,jsonb) FROM public,anon,authenticated;
REVOKE ALL ON FUNCTION public.rehber_effective_permissions_v129(public.member_role,jsonb) FROM public,anon,authenticated;

CREATE FUNCTION public.rehber_v129_department_permission_payload_valid(p_permissions jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_typeof(p_permissions)='object'
    AND (NOT (p_permissions ? 'cash.departmentLedger.view') OR jsonb_typeof(p_permissions->'cash.departmentLedger.view')='boolean')
    AND (NOT (p_permissions ? 'cash.departmentLedger.create') OR jsonb_typeof(p_permissions->'cash.departmentLedger.create')='boolean')
    AND (NOT (p_permissions ? 'cash.departmentLedger.edit') OR jsonb_typeof(p_permissions->'cash.departmentLedger.edit')='boolean')
    AND (NOT (p_permissions ? 'cash.departmentLedger.undo') OR jsonb_typeof(p_permissions->'cash.departmentLedger.undo')='boolean');
$$;
REVOKE ALL ON FUNCTION public.rehber_v129_department_permission_payload_valid(jsonb) FROM public,anon,authenticated;

ALTER FUNCTION public.create_rehber_employee_invite(text,text,text,public.member_role,jsonb) RENAME TO create_rehber_employee_invite_v129;
CREATE FUNCTION public.create_rehber_employee_invite(p_display_name text,p_email text,p_phone text,p_role public.member_role,p_permissions jsonb)
RETURNS TABLE(invite_id uuid,invite_code text,expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_row record; v_permissions jsonb:=coalesce(p_permissions,'{}'::jsonb)||jsonb_build_object('__manualPermissions',true); v_org_id uuid;
BEGIN
  IF NOT public.rehber_v129_department_permission_payload_valid(v_permissions) THEN RAISE EXCEPTION USING errcode='22023',message='Bölümler arası cari izin değerleri geçersiz.'; END IF;
  SELECT m.organization_id INTO v_org_id FROM public.organization_members m WHERE m.user_id=auth.uid() AND m.role='admin' ORDER BY m.created_at LIMIT 1;
  IF v_org_id IS NULL THEN RAISE EXCEPTION USING errcode='42501',message='Personel davetini yalnız yönetici oluşturabilir.'; END IF;
  FOR v_row IN SELECT * FROM public.create_rehber_employee_invite_v129(p_display_name,p_email,p_phone,p_role,v_permissions-ARRAY['cash.departmentLedger.view','cash.departmentLedger.create','cash.departmentLedger.edit','cash.departmentLedger.undo']) LOOP
    UPDATE public.employee_invites SET permissions=v_permissions WHERE id=v_row.invite_id AND organization_id=v_org_id AND role='custom';
    IF NOT FOUND THEN RAISE EXCEPTION USING errcode='42501',message='Aynı kuruluşta personel daveti bulunamadı.'; END IF;
    RETURN QUERY SELECT v_row.invite_id,v_row.invite_code,v_row.expires_at;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.create_rehber_employee_invite(text,text,text,public.member_role,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.create_rehber_employee_invite(text,text,text,public.member_role,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.create_rehber_employee_invite_v129(text,text,text,public.member_role,jsonb) FROM public,anon,authenticated;

ALTER FUNCTION public.update_rehber_employee_permissions(uuid,jsonb) RENAME TO update_rehber_employee_permissions_v129;
CREATE FUNCTION public.update_rehber_employee_permissions(p_user_id uuid,p_permissions jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_permissions jsonb:=coalesce(p_permissions,'{}'::jsonb)||jsonb_build_object('__manualPermissions',true); v_existing jsonb; v_org_id uuid; v_role public.member_role;
BEGIN
  IF NOT public.rehber_v129_department_permission_payload_valid(v_permissions) THEN RAISE EXCEPTION USING errcode='22023',message='Bölümler arası cari izin değerleri geçersiz.'; END IF;
  SELECT m.organization_id,m.role INTO v_org_id,v_role FROM public.organization_members m WHERE m.user_id=auth.uid() ORDER BY m.created_at LIMIT 1;
  IF v_org_id IS NULL OR v_role<>'admin' THEN RAISE EXCEPTION USING errcode='42501',message='Personel izinlerini yalnız yönetici değiştirebilir.'; END IF;
  SELECT permissions INTO v_existing FROM public.organization_members WHERE organization_id=v_org_id AND user_id=p_user_id AND role='custom' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING errcode='P0002',message='Aynı kuruluşta özel personel hesabı bulunamadı.'; END IF;
  IF NOT coalesce(p_permissions ? 'cash.departmentLedger.view',false) THEN v_permissions:=jsonb_set(v_permissions,'{cash.departmentLedger.view}',coalesce(v_existing->'cash.departmentLedger.view','false'::jsonb),true); END IF;
  IF NOT coalesce(p_permissions ? 'cash.departmentLedger.create',false) THEN v_permissions:=jsonb_set(v_permissions,'{cash.departmentLedger.create}',coalesce(v_existing->'cash.departmentLedger.create','false'::jsonb),true); END IF;
  IF NOT coalesce(p_permissions ? 'cash.departmentLedger.edit',false) THEN v_permissions:=jsonb_set(v_permissions,'{cash.departmentLedger.edit}',coalesce(v_existing->'cash.departmentLedger.edit','false'::jsonb),true); END IF;
  IF NOT coalesce(p_permissions ? 'cash.departmentLedger.undo',false) THEN v_permissions:=jsonb_set(v_permissions,'{cash.departmentLedger.undo}',coalesce(v_existing->'cash.departmentLedger.undo','false'::jsonb),true); END IF;
  IF NOT public.rehber_v129_department_permission_payload_valid(v_permissions) THEN RAISE EXCEPTION USING errcode='22023',message='Bölümler arası cari izin değerleri geçersiz.'; END IF;
  PERFORM public.update_rehber_employee_permissions_v129(p_user_id,v_permissions-ARRAY['cash.departmentLedger.view','cash.departmentLedger.create','cash.departmentLedger.edit','cash.departmentLedger.undo']);
  UPDATE public.organization_members SET permissions=v_permissions WHERE organization_id=v_org_id AND user_id=p_user_id AND role='custom';
END;
$$;
REVOKE ALL ON FUNCTION public.update_rehber_employee_permissions(uuid,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.update_rehber_employee_permissions(uuid,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.update_rehber_employee_permissions_v129(uuid,jsonb) FROM public,anon,authenticated;

ALTER FUNCTION public.update_rehber_invite_permissions(uuid,jsonb) RENAME TO update_rehber_invite_permissions_v129;
CREATE FUNCTION public.update_rehber_invite_permissions(p_invite_id uuid,p_permissions jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_permissions jsonb:=coalesce(p_permissions,'{}'::jsonb)||jsonb_build_object('__manualPermissions',true); v_existing jsonb; v_org_id uuid; v_role public.member_role;
BEGIN
  IF NOT public.rehber_v129_department_permission_payload_valid(v_permissions) THEN RAISE EXCEPTION USING errcode='22023',message='Bölümler arası cari izin değerleri geçersiz.'; END IF;
  SELECT m.organization_id,m.role INTO v_org_id,v_role FROM public.organization_members m WHERE m.user_id=auth.uid() ORDER BY m.created_at LIMIT 1;
  IF v_org_id IS NULL OR v_role<>'admin' THEN RAISE EXCEPTION USING errcode='42501',message='Davet izinlerini yalnız yönetici değiştirebilir.'; END IF;
  SELECT permissions INTO v_existing FROM public.employee_invites WHERE id=p_invite_id AND organization_id=v_org_id AND role='custom' AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>pg_catalog.now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING errcode='P0002',message='Aynı kuruluşta bekleyen özel personel daveti bulunamadı.'; END IF;
  IF NOT coalesce(p_permissions ? 'cash.departmentLedger.view',false) THEN v_permissions:=jsonb_set(v_permissions,'{cash.departmentLedger.view}',coalesce(v_existing->'cash.departmentLedger.view','false'::jsonb),true); END IF;
  IF NOT coalesce(p_permissions ? 'cash.departmentLedger.create',false) THEN v_permissions:=jsonb_set(v_permissions,'{cash.departmentLedger.create}',coalesce(v_existing->'cash.departmentLedger.create','false'::jsonb),true); END IF;
  IF NOT coalesce(p_permissions ? 'cash.departmentLedger.edit',false) THEN v_permissions:=jsonb_set(v_permissions,'{cash.departmentLedger.edit}',coalesce(v_existing->'cash.departmentLedger.edit','false'::jsonb),true); END IF;
  IF NOT coalesce(p_permissions ? 'cash.departmentLedger.undo',false) THEN v_permissions:=jsonb_set(v_permissions,'{cash.departmentLedger.undo}',coalesce(v_existing->'cash.departmentLedger.undo','false'::jsonb),true); END IF;
  IF NOT public.rehber_v129_department_permission_payload_valid(v_permissions) THEN RAISE EXCEPTION USING errcode='22023',message='Bölümler arası cari izin değerleri geçersiz.'; END IF;
  PERFORM public.update_rehber_invite_permissions_v129(p_invite_id,v_permissions-ARRAY['cash.departmentLedger.view','cash.departmentLedger.create','cash.departmentLedger.edit','cash.departmentLedger.undo']);
  UPDATE public.employee_invites SET permissions=v_permissions WHERE id=p_invite_id AND organization_id=v_org_id AND role='custom' AND accepted_at IS NULL AND revoked_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.update_rehber_invite_permissions(uuid,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.update_rehber_invite_permissions(uuid,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.update_rehber_invite_permissions_v129(uuid,jsonb) FROM public,anon,authenticated;

ALTER FUNCTION public.rehber_permission_view(jsonb,jsonb,public.member_role) RENAME TO rehber_permission_view_v129;
CREATE FUNCTION public.rehber_permission_view(p_state jsonb,p_permissions jsonb,p_role public.member_role)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_state jsonb:=public.rehber_permission_view_v129(p_state,p_permissions,p_role);
BEGIN
  IF p_role<>'admin' AND NOT coalesce((p_permissions->'cash.departmentLedger.view')='true'::jsonb,false) THEN
    v_state:=jsonb_set(v_state,'{departmentLedgerEntries}','[]'::jsonb,true);
  END IF;
  RETURN v_state;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_permission_view(jsonb,jsonb,public.member_role) FROM public,anon,authenticated;
REVOKE ALL ON FUNCTION public.rehber_permission_view_v129(jsonb,jsonb,public.member_role) FROM public,anon,authenticated;

ALTER FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) RENAME TO rehber_collection_operation_allowed_v129;
CREATE FUNCTION public.rehber_collection_operation_allowed(p_key text,p_operation text,p_old_row jsonb,p_new_row jsonb,p_old_state jsonb,p_new_state jsonb,p_role public.member_role,p_permissions jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_flag text; v_base_old jsonb; v_base_new jsonb;
BEGIN
  IF p_key<>'departmentLedgerEntries' THEN
    RETURN public.rehber_collection_operation_allowed_v129(p_key,p_operation,p_old_row,p_new_row,p_old_state,p_new_state,p_role,p_permissions);
  END IF;
  IF p_role='admin' THEN RETURN p_operation IN ('create','edit'); END IF;
  IF p_old_row IS NULL AND p_operation='create' AND p_new_row IS NOT NULL THEN
    RETURN coalesce((p_permissions->'cash.departmentLedger.create')='true'::jsonb,false)
      AND coalesce((p_new_row->'settlements')='[]'::jsonb,false)
      AND nullif(p_new_row->>'fundingId','') IS NULL;
  END IF;
  IF p_operation<>'edit' OR p_old_row IS NULL OR p_new_row IS NULL THEN RETURN false; END IF;
  v_base_old:=p_old_row-ARRAY['fundingId','settlements','updatedAt','updatedByUserId','status','reversedAt','reversedByUserId','reversalReason'];
  v_base_new:=p_new_row-ARRAY['fundingId','settlements','updatedAt','updatedByUserId','status','reversedAt','reversedByUserId','reversalReason'];
  IF v_base_old IS DISTINCT FROM v_base_new THEN RETURN false; END IF;
  IF p_old_row->'fundingId' IS DISTINCT FROM p_new_row->'fundingId'
      AND p_old_row->'settlements' IS NOT DISTINCT FROM p_new_row->'settlements'
      AND p_old_row->>'status' IS NOT DISTINCT FROM p_new_row->>'status' THEN
    RETURN coalesce((p_permissions->'cash.departmentLedger.edit')='true'::jsonb,false);
  END IF;
  IF p_old_row->'settlements' IS DISTINCT FROM p_new_row->'settlements'
      OR p_old_row->>'status' IS DISTINCT FROM p_new_row->>'status' THEN
    RETURN coalesce((p_permissions->'cash.departmentLedger.create')='true'::jsonb,false)
      OR coalesce((p_permissions->'cash.departmentLedger.undo')='true'::jsonb,false);
  END IF;
  RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) FROM public,anon,authenticated;
REVOKE ALL ON FUNCTION public.rehber_collection_operation_allowed_v129(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) FROM public,anon,authenticated;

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
    'partnerAccounts','cash','partnerExpenses','cash','partnerPayments','cash','departmentLedgerEntries','cash'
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
    if v_key='departmentLedgerEntries' then v_visible:=coalesce((v_permissions->'cash.departmentLedger.view')='true'::jsonb,false); end if;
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


REVOKE ALL ON FUNCTION public.save_rehber_workspace_state(bigint,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_rehber_workspace_state(bigint,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.rehber_prevent_bulk_workspace_reset()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_keys text[] := ARRAY['models','items','purchaseInvoices','purchaseInvoiceFunding','pendingPurchases','sales','returns','payments','customers','suppliers','supplierPayments','supplierCredits','vehicles','services','products','inventoryMovements','workOrders','appointments','warrantyCases','scrapBatteries','scrapDeposits','scrapMovements','scrapPriceLists','cashAccounts','cashMovements','companyCards','companyCardCharges','companyCardPayments','expenses','fixedAssets','partnerAccounts','partnerExpenses','partnerPayments','departmentLedgerEntries','departmentClosures','marketReports'];
BEGIN
  IF TG_OP='UPDATE'
    AND EXISTS(SELECT 1 FROM pg_catalog.unnest(v_keys) AS collection(key) WHERE CASE WHEN pg_catalog.jsonb_typeof(coalesce(OLD.state->collection.key,'[]'::jsonb))='array' THEN pg_catalog.jsonb_array_length(coalesce(OLD.state->collection.key,'[]'::jsonb)) ELSE 0 END>0)
    AND NOT EXISTS(SELECT 1 FROM pg_catalog.unnest(v_keys) AS collection(key) WHERE CASE WHEN pg_catalog.jsonb_typeof(coalesce(NEW.state->collection.key,'[]'::jsonb))='array' THEN pg_catalog.jsonb_array_length(coalesce(NEW.state->collection.key,'[]'::jsonb)) ELSE 0 END>0) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Toplu kayıt sıfırlama kapalıdır. Kayıtlar korunmuştur.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_prevent_bulk_workspace_reset() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.rehber_validate_department_ledger_invariants()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid:=auth.uid(); v_role public.member_role; v_permissions jsonb; v_rows jsonb; v_old_rows jsonb;
  v_row jsonb; v_old_row jsonb; v_item jsonb; v_old_item jsonb; v_id text; v_funding_id text;
  v_now timestamptz:=pg_catalog.transaction_timestamp(); v_total bigint; v_transfer_amount bigint; v_used bigint;
  v_seen text[]:=ARRAY[]::text[]; v_requests text[]:=ARRAY[]::text[]; v_funding_ids text[]:=ARRAY[]::text[]; v_settlement_ids text[]:=ARRAY[]::text[]; v_settlement_requests text[]:=ARRAY[]::text[];
  v_key text; v_changed boolean; v_entry_changed boolean; v_new_settlement boolean; v_entry_status text; v_new_rows jsonb:='[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bölümler arası cari kaydı için doğrulanmış oturum gerekli.'; END IF;
  SELECT m.role,public.rehber_effective_permissions(m.role,m.permissions) INTO v_role,v_permissions
    FROM public.organization_members m WHERE m.organization_id=NEW.organization_id AND m.user_id=v_uid LIMIT 1;
  IF v_role IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bölüm cari işlemi aynı kuruluşun aktif personeli tarafından yapılmalı.'; END IF;
  v_rows:=NEW.state->'departmentLedgerEntries';
  IF v_rows IS NULL THEN v_rows:='[]'::jsonb; END IF;
  IF jsonb_typeof(v_rows)<>'array' OR jsonb_array_length(v_rows)>10000 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bölüm cari listesi geçersiz.'; END IF;
  v_old_rows:=CASE WHEN TG_OP='UPDATE' AND jsonb_typeof(OLD.state->'departmentLedgerEntries')='array' THEN OLD.state->'departmentLedgerEntries' ELSE '[]'::jsonb END;

  IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_old_rows) old_entry(value) WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_rows) fresh_entry(value) WHERE fresh_entry.value->>'id'=old_entry.value->>'id')) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Bölüm cari kayıtları silinemez; gerekçeli ters kayıt kullanın.';
  END IF;
  FOR v_row IN SELECT value FROM jsonb_array_elements(v_rows) LOOP
    v_id:=coalesce(v_row->>'id','');
    IF v_id='' OR v_id=ANY(v_seen) OR coalesce(v_row->>'requestKey','')='' OR (v_row->>'requestKey')=ANY(v_requests) THEN RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Bölüm cari kimliği veya tekil anahtarı eksik/yinelenmiş.'; END IF;
    v_seen:=array_append(v_seen,v_id);v_requests:=array_append(v_requests,v_row->>'requestKey');
    IF v_row->>'fromDepartment' NOT IN ('Akü','Detailing','Servis') OR v_row->>'toDepartment' NOT IN ('Akü','Detailing','Servis') OR v_row->>'fromDepartment'=v_row->>'toDepartment' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Borçlu/alacaklı bölüm geçersiz.'; END IF;
    IF coalesce(v_row->>'amountCents','') !~ '^[1-9][0-9]*$' OR round((v_row->>'amount')::numeric*100)<>(v_row->>'amountCents')::bigint THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bölüm cari tutarı kuruş hassasiyetinde olmalı.'; END IF;
    IF nullif(v_row->>'transactionDate','') IS NOT NULL AND (v_row->>'transactionDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (v_row->>'transactionDate')::date::text<>v_row->>'transactionDate') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Fiilî bölüm cari tarihi geçersiz; bilinmeyen tarihi boş bırakın.'; END IF;
    IF coalesce(v_row->>'status','active') NOT IN ('active','reversed') OR jsonb_typeof(coalesce(v_row->'settlements','[]'::jsonb))<>'array' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bölüm cari durumu veya mahsuplar geçersiz.'; END IF;
    SELECT value INTO v_old_row FROM jsonb_array_elements(v_old_rows) WHERE value->>'id'=v_id LIMIT 1;
    v_entry_changed:=v_old_row IS NULL OR v_old_row IS DISTINCT FROM v_row;
    IF v_old_row IS NULL THEN
      IF coalesce(v_row->>'status','active')<>'active' OR nullif(v_row->>'reversalReason','') IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Yeni bölüm cari kaydı etkin olarak açılmalı; eski kayıtlar ters kayıtla korunur.'; END IF;
      IF v_role<>'admin' AND NOT coalesce((v_permissions->'cash.departmentLedger.create')='true'::jsonb,false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bölüm cari oluşturma yetkiniz yok.'; END IF;
      IF nullif(v_row->>'fundingId','') IS NOT NULL OR jsonb_array_length(coalesce(v_row->'settlements','[]'::jsonb))<>0 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Yeni bölüm cari kaydına fatura kanıtı/mahsup sonradan bağlanmalıdır.'; END IF;
      v_row:=jsonb_set(v_row,'{createdByUserId}',to_jsonb(v_uid::text),true);
      v_row:=jsonb_set(v_row,'{updatedByUserId}',to_jsonb(v_uid::text),true);
      v_row:=jsonb_set(v_row,'{recordedAt}',to_jsonb(v_now::text),true);
      v_row:=jsonb_set(v_row,'{updatedAt}',to_jsonb(v_now::text),true);
    ELSE
      IF (v_old_row-'fundingId'-'settlements'-'status'-'reversedAt'-'reversedByUserId'-'reversalReason'-'updatedAt'-'updatedByUserId') IS DISTINCT FROM (v_row-'fundingId'-'settlements'-'status'-'reversedAt'-'reversedByUserId'-'reversalReason'-'updatedAt'-'updatedByUserId') THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='İç cari ana alanları değiştirilemez; yeni kayıt veya ters kayıt kullanın.'; END IF;
      IF v_old_row->'fundingId' IS DISTINCT FROM v_row->'fundingId' AND v_role<>'admin' AND NOT coalesce((v_permissions->'cash.departmentLedger.edit')='true'::jsonb,false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Fatura kanıtı bağlantısını düzenleme yetkiniz yok.'; END IF;
      IF v_old_row->>'status' IS DISTINCT FROM v_row->>'status' THEN
        IF v_old_row->>'status'<>'active' OR v_row->>'status'<>'reversed' OR v_role<>'admin' AND NOT coalesce((v_permissions->'cash.departmentLedger.undo')='true'::jsonb,false) OR nullif(v_row->>'reversalReason','') IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Bölüm cari ters kaydı geçersiz veya yetkisiz.'; END IF;
        v_row:=jsonb_set(v_row,'{reversedAt}',to_jsonb(v_now::text),true);v_row:=jsonb_set(v_row,'{reversedByUserId}',to_jsonb(v_uid::text),true);
      END IF;
      IF v_old_row->'settlements' IS DISTINCT FROM v_row->'settlements' THEN
        IF jsonb_typeof(coalesce(v_row->'settlements','[]'::jsonb))<>'array' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Mahsup listesi geçersiz.'; END IF;
        FOR v_old_item IN SELECT value FROM jsonb_array_elements(coalesce(v_old_row->'settlements','[]'::jsonb)) LOOP
          SELECT value INTO v_item FROM jsonb_array_elements(coalesce(v_row->'settlements','[]'::jsonb)) WHERE value->>'id'=v_old_item->>'id' LIMIT 1;
          IF v_item IS NULL THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Mahsup geçmişi silinemez.'; END IF;
          IF v_item IS DISTINCT FROM v_old_item THEN
            IF v_old_item->>'status'<>'active' OR v_item->>'status'<>'reversed' OR v_role<>'admin' AND NOT coalesce((v_permissions->'cash.departmentLedger.undo')='true'::jsonb,false) OR nullif(v_item->>'reversalReason','') IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Mahsup ters kaydı geçersiz veya yetkisiz.'; END IF;
            IF (v_item-'status'-'reversedAt'-'reversedByUserId'-'reversalReason') IS DISTINCT FROM (v_old_item-'status'-'reversedAt'-'reversedByUserId'-'reversalReason') THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Mahsup ana alanları değiştirilemez.'; END IF;
            v_item:=jsonb_set(v_item,'{reversedAt}',to_jsonb(v_now::text),true);v_item:=jsonb_set(v_item,'{reversedByUserId}',to_jsonb(v_uid::text),true);
            v_row:=jsonb_set(v_row,ARRAY['settlements'],(SELECT jsonb_agg(CASE WHEN value->>'id'=v_item->>'id' THEN v_item ELSE value END ORDER BY ordinality) FROM jsonb_array_elements(v_row->'settlements') WITH ORDINALITY),true);
          END IF;
        END LOOP;
      END IF;
      IF v_entry_changed THEN v_row:=jsonb_set(v_row,'{updatedByUserId}',to_jsonb(v_uid::text),true);v_row:=jsonb_set(v_row,'{updatedAt}',to_jsonb(v_now::text),true); END IF;
    END IF;

    IF nullif(v_row->>'fundingId','') IS NOT NULL AND v_row->>'status'<>'reversed' THEN
      v_funding_id:=v_row->>'fundingId';
      IF v_old_row IS NOT NULL AND v_old_row->>'fundingId' IS DISTINCT FROM v_funding_id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(OLD.state->'purchaseInvoiceFunding','[]'::jsonb)) f(value) WHERE f.value->>'id'=v_funding_id) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Sonradan bağlanan fatura kanıtı önceki kayıtlarda bulunmalıdır; aynı işlemde yeni finansman yaratılmaz.'; END IF;
      IF v_funding_id=ANY(v_funding_ids) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(NEW.state->'purchaseInvoiceFunding','[]'::jsonb)) f(value) WHERE f.value->>'id'=v_funding_id AND f.value->>'status'='active' AND f.value->>'sourceType'='department_pending' AND f.value->>'invoiceId'=v_row->>'invoiceId' AND f.value->>'department'=v_row->>'toDepartment' AND (f.value->>'amountCents')::bigint=(v_row->>'amountCents')::bigint) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Bağlı fatura payı mevcut, etkin ve aynı fatura/bölüm/tutarda olmalı.'; END IF;
      v_funding_ids:=array_append(v_funding_ids,v_funding_id);
    END IF;
    IF v_row->>'invoiceId' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(OLD.state->'purchaseInvoices','[]'::jsonb)) i(value) WHERE i.value->>'id'=v_row->>'invoiceId' AND i.value->>'invoiceNo'=v_row->>'invoiceReference') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Yalnız önceki kayıtlarda bulunan alış faturası bağlanabilir.'; END IF;

    v_total:=0;
    FOR v_item IN SELECT value FROM jsonb_array_elements(coalesce(v_row->'settlements','[]'::jsonb)) LOOP
      IF coalesce(v_item->>'id','')='' OR v_item->>'id'=ANY(v_settlement_ids) OR coalesce(v_item->>'requestKey','')='' OR v_item->>'requestKey'=ANY(v_settlement_requests) THEN RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Mahsup kimliği veya tekil anahtarı eksik/yinelenmiş.'; END IF;
      v_settlement_ids:=array_append(v_settlement_ids,v_item->>'id');v_settlement_requests:=array_append(v_settlement_requests,v_item->>'requestKey');
      SELECT value INTO v_old_item FROM jsonb_array_elements(coalesce(v_old_row->'settlements','[]'::jsonb)) WHERE value->>'id'=v_item->>'id' LIMIT 1;
      v_new_settlement:=v_old_item IS NULL;
      IF v_new_settlement THEN
        IF v_role<>'admin' AND NOT coalesce((v_permissions->'cash.departmentLedger.create')='true'::jsonb,false) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Yeni bölüm mahsupu ekleme yetkiniz yok.'; END IF;
        IF v_item->>'status'<>'active' THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Yeni mahsup etkin olarak eklenmelidir.'; END IF;
        v_item:=jsonb_set(v_item,'{createdByUserId}',to_jsonb(v_uid::text),true);v_item:=jsonb_set(v_item,'{recordedAt}',to_jsonb(v_now::text),true);
        v_row:=jsonb_set(v_row,ARRAY['settlements'],(SELECT jsonb_agg(CASE WHEN value->>'id'=v_item->>'id' THEN v_item ELSE value END ORDER BY ordinality) FROM jsonb_array_elements(v_row->'settlements') WITH ORDINALITY),true);
      END IF;
      IF v_item->>'kind' NOT IN ('offset','cash_transfer') OR v_item->>'status' NOT IN ('active','reversed') OR coalesce(v_item->>'amountCents','') !~ '^[1-9][0-9]*$' OR round((v_item->>'amount')::numeric*100)<>(v_item->>'amountCents')::bigint THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Mahsup türü, durumu veya tutarı geçersiz.'; END IF;
      IF nullif(v_item->>'transactionDate','') IS NOT NULL AND (v_item->>'transactionDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (v_item->>'transactionDate')::date::text<>v_item->>'transactionDate') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Mahsup fiilî tarihi geçersiz.'; END IF;
      IF v_item->>'status'='active' THEN v_total:=v_total+(v_item->>'amountCents')::bigint; END IF;
      IF v_item->>'kind'='cash_transfer' THEN
        IF v_new_settlement AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(OLD.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer' AND m.value->>'sourceId'=v_item->>'cashTransferId' AND m.value->>'transferSide'='source') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Yalnız önceki kayıtlardaki mevcut kasa devri bağlanabilir.'; END IF;
        IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(NEW.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer' AND m.value->>'sourceId'=v_item->>'cashTransferId' AND m.value->>'transferSide'='source')
          OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(NEW.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer' AND m.value->>'sourceId'=v_item->>'cashTransferId' AND m.value->>'transferSide'='destination')
          OR v_item->>'status'='active' AND EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(NEW.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer_reversal' AND m.value->>'sourceId'=v_item->>'cashTransferId') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Yalnız eşlenmiş ve etkin mevcut kasa devri bağlanabilir.'; END IF;
        SELECT round((m.value->>'amount')::numeric*100)::bigint INTO v_transfer_amount FROM jsonb_array_elements(coalesce(NEW.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer' AND m.value->>'sourceId'=v_item->>'cashTransferId' AND m.value->>'transferSide'='source' LIMIT 1;
        SELECT coalesce(sum((s.value->>'amountCents')::bigint),0) INTO v_used FROM jsonb_array_elements(v_rows) e(value) CROSS JOIN LATERAL jsonb_array_elements(coalesce(e.value->'settlements','[]'::jsonb)) s(value) WHERE s.value->>'kind'='cash_transfer' AND s.value->>'cashTransferId'=v_item->>'cashTransferId' AND s.value->>'status'='active';
        IF v_used>v_transfer_amount THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Bağlanan bölüm tutarları mevcut kasa devrini aşamaz.'; END IF;
      ELSIF nullif(v_item->>'cashTransferId','') IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='İç mahsup kasa devri kimliği taşıyamaz.';
      END IF;
    END LOOP;
    IF v_total>(v_row->>'amountCents')::bigint THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Aktif mahsuplar iç cari tutarını aşamaz.'; END IF;
    IF v_row->>'status'='reversed' AND v_total<>0 THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='İç cari ters kaydı öncesi etkin mahsuplar ayrı gerekçeli ters kayıtla kapatılmalıdır.'; END IF;
    v_new_rows:=v_new_rows||jsonb_build_array(v_row);
  END LOOP;
  NEW.state:=jsonb_set(NEW.state,'{departmentLedgerEntries}',v_new_rows,true);
  RETURN NEW;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR datetime_field_overflow THEN
  RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Bölüm cari verisi sayısal/tarih doğrulamasından geçemedi.';
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_validate_department_ledger_invariants() FROM public,anon,authenticated;
DROP TRIGGER IF EXISTS trg_rehber_validate_department_ledger_invariants ON public.rehber_workspace_state;
CREATE TRIGGER trg_rehber_validate_department_ledger_invariants BEFORE INSERT OR UPDATE OF state ON public.rehber_workspace_state FOR EACH ROW EXECUTE FUNCTION public.rehber_validate_department_ledger_invariants();

COMMIT;
