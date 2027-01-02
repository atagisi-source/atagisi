-- Local-only forward migration draft. Do not apply before isolated staging rehearsal and separate release approval.
-- Allows an actual paired cash transfer and its internal department debt reduction in one workspace revision.
BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rehber-oto:department-cash-payment:013',0));
LOCK TABLE public.rehber_workspace_state IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE _department_payment_function_baseline ON COMMIT DROP AS
SELECT p.proowner,p.proacl
FROM pg_catalog.pg_proc p
WHERE p.oid='public.rehber_validate_department_ledger_invariants()'::regprocedure;
DO $$
DECLARE v_definition text; v_count integer;
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.rehber_validate_department_ledger_invariants()'::regprocedure) INTO v_definition;
  SELECT count(*) INTO v_count FROM _department_payment_function_baseline;
  IF v_count<>1 OR position('Yalnız önceki kayıtlardaki mevcut kasa devri bağlanabilir.' in v_definition)=0
    OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger t WHERE t.tgrelid='public.rehber_workspace_state'::regclass AND t.tgname='trg_rehber_validate_department_ledger_invariants' AND NOT t.tgisinternal) THEN
    RAISE EXCEPTION 'Department cash payment migration baseline changed; no function was replaced.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rehber_validate_department_ledger_invariants()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid:=auth.uid(); v_role public.member_role; v_permissions jsonb; v_rows jsonb; v_old_rows jsonb;
  v_row jsonb; v_old_row jsonb; v_item jsonb; v_old_item jsonb; v_id text; v_funding_id text;
  v_now timestamptz:=pg_catalog.transaction_timestamp(); v_total bigint; v_transfer_amount bigint; v_used bigint;
  v_seen text[]:=ARRAY[]::text[]; v_requests text[]:=ARRAY[]::text[]; v_funding_ids text[]:=ARRAY[]::text[]; v_settlement_ids text[]:=ARRAY[]::text[]; v_settlement_requests text[]:=ARRAY[]::text[];
  v_key text; v_changed boolean; v_entry_changed boolean; v_new_settlement boolean; v_entry_status text; v_new_rows jsonb:='[]'::jsonb; v_payment_mode text;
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
      v_payment_mode:=coalesce(v_item->>'paymentMode','');
      IF v_payment_mode NOT IN ('','department_cash_payment') OR (v_payment_mode='department_cash_payment' AND v_item->>'kind'<>'cash_transfer') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Kasadan bölüm ödeme türü geçersiz.'; END IF;
      IF v_new_settlement AND v_payment_mode='department_cash_payment' THEN
        IF v_role<>'admin' AND (NOT coalesce((v_permissions->'cash.departmentLedger.create')='true'::jsonb,false) OR NOT coalesce((v_permissions->'cash.transfer.create')='true'::jsonb,false) OR NOT coalesce((v_permissions->'cash.transfer.view')='true'::jsonb,false) OR NOT coalesce((v_permissions->'cash.statement.view')='true'::jsonb,false) OR NOT coalesce((v_permissions->'cash.create')='true'::jsonb,false) OR NOT coalesce((v_permissions->'cash.edit')='true'::jsonb,false)) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Kasadan bölüm borcu ödeme ve bağlı devir için tüm ilgili yetkiler gerekli.'; END IF;
        IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(OLD.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer' AND m.value->>'sourceId'=v_item->>'cashTransferId') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Kasadan bölüm ödemesi aynı güncellemede oluşturulan yeni bir devir olmalı; mevcut devir yeniden ödeme sayılamaz.'; END IF;
        IF nullif(v_item->>'transactionDate','') IS NULL OR nullif(btrim(v_item->>'sourceReference'),'') IS NULL
          OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(NEW.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer' AND m.value->>'sourceId'=v_item->>'cashTransferId' AND m.value->>'transferSide'='source' AND m.value->>'date'=v_item->>'transactionDate' AND m.value->>'transferReference'=v_item->>'sourceReference' AND round((m.value->>'amount')::numeric*100)=(v_item->>'amountCents')::bigint)
          OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(NEW.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer' AND m.value->>'sourceId'=v_item->>'cashTransferId' AND m.value->>'transferSide'='destination' AND m.value->>'date'=v_item->>'transactionDate' AND m.value->>'transferReference'=v_item->>'sourceReference' AND round((m.value->>'amount')::numeric*100)=(v_item->>'amountCents')::bigint) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Kasadan bölüm ödemesi aynı transaction içinde tarih, belge referansı ve kuruş tutarında iki uçlu yeni devre bağlanmalı.'; END IF;
      END IF;
      IF nullif(v_item->>'transactionDate','') IS NOT NULL AND (v_item->>'transactionDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (v_item->>'transactionDate')::date::text<>v_item->>'transactionDate') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Mahsup fiilî tarihi geçersiz.'; END IF;
      IF v_item->>'status'='active' THEN v_total:=v_total+(v_item->>'amountCents')::bigint; END IF;
      IF v_item->>'kind'='cash_transfer' THEN
        IF v_new_settlement AND v_payment_mode<>'department_cash_payment' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(OLD.state->'cashMovements','[]'::jsonb)) m(value) WHERE m.value->>'sourceType'='cash_transfer' AND m.value->>'sourceId'=v_item->>'cashTransferId' AND m.value->>'transferSide'='source') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Yeni mahsup yalnız önceki kayıtlardaki mevcut kasa devrine bağlanabilir; yeni devir işaretli atomik ödemeyle oluşturulur.'; END IF;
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

DO $$
DECLARE v_definition text; v_owner oid; v_acl aclitem[]; v_old_owner oid; v_old_acl aclitem[];
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.rehber_validate_department_ledger_invariants()'::regprocedure),p.proowner,p.proacl
    INTO v_definition,v_owner,v_acl FROM pg_catalog.pg_proc p WHERE p.oid='public.rehber_validate_department_ledger_invariants()'::regprocedure;
  SELECT proowner,proacl INTO v_old_owner,v_old_acl FROM _department_payment_function_baseline;
  IF position('department_cash_payment' in v_definition)=0 OR position('aynı transaction içinde' in v_definition)=0
    OR position('Yalnız önceki kayıtlardaki mevcut kasa devri bağlanabilir.' in v_definition)>0
    OR v_owner IS DISTINCT FROM v_old_owner OR v_acl IS DISTINCT FROM v_old_acl THEN
    RAISE EXCEPTION 'Department cash payment function or owner/ACL verification failed.';
  END IF;
END;
$$;
COMMIT;
