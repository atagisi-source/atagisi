-- Keep personal fixed-asset payment identity behind the personal-account grant.
-- This migration does not change stored business records.
BEGIN;

ALTER FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb)
  RENAME TO rehber_collection_operation_allowed_v130;
CREATE FUNCTION public.rehber_collection_operation_allowed(
  p_key text,p_operation text,p_old_row jsonb,p_new_row jsonb,
  p_old_state jsonb,p_new_state jsonb,p_role public.member_role,p_permissions jsonb
)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_old_payments jsonb:='[]'::jsonb;
  v_new_payments jsonb:='[]'::jsonb;
  v_old_payment jsonb;
  v_new_payment jsonb;
  v_amount numeric;
  v_paid numeric;
BEGIN
  IF p_key='fixedAssets' AND p_role<>'admin' THEN
    IF p_old_row IS NOT NULL AND jsonb_typeof(p_old_row->'payments')='array' THEN v_old_payments:=p_old_row->'payments'; END IF;
    IF p_new_row IS NOT NULL AND jsonb_typeof(p_new_row->'payments')='array' THEN v_new_payments:=p_new_row->'payments'; END IF;

    -- New personal payer links need explicit personal-account access and create permission.
    FOR v_new_payment IN
      SELECT value FROM jsonb_array_elements(v_new_payments)
      WHERE value->>'payerType'='personal'
    LOOP
      SELECT value INTO v_old_payment FROM jsonb_array_elements(v_old_payments)
        WHERE value->>'id'=v_new_payment->>'id' LIMIT 1;
      IF v_old_payment IS NULL THEN
        IF NOT coalesce((p_permissions->'cash.partners.view')='true'::jsonb,false)
            OR NOT coalesce((p_permissions->'cash.partners.create')='true'::jsonb,false) THEN RETURN false; END IF;
        IF nullif(v_new_payment->>'partnerId','') IS NULL
            OR coalesce(v_new_payment->>'accountId','')<>''
            OR nullif(v_new_payment->>'requestKey','') IS NULL
            OR v_new_payment->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            OR NOT coalesce(pg_input_is_valid(v_new_payment->>'date','date'),false)
            OR NOT coalesce(pg_input_is_valid(v_new_payment->>'amount','numeric'),false)
            OR NOT coalesce(pg_input_is_valid(p_new_row->>'amount','numeric'),false) THEN RETURN false; END IF;
        v_amount:=(v_new_payment->>'amount')::numeric;
        IF v_amount<=0 OR round(v_amount*100)<>v_amount*100 THEN RETURN false; END IF;
        IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_new_state->'partnerAccounts','[]'::jsonb)) account(value)
          WHERE account.value->>'id'=v_new_payment->>'partnerId') THEN RETURN false; END IF;
        IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_new_payments) payment(value)
          WHERE NOT coalesce(pg_input_is_valid(payment.value->>'amount','numeric'),false)) THEN RETURN false; END IF;
        SELECT coalesce(sum((payment.value->>'amount')::numeric),0) INTO v_paid
          FROM jsonb_array_elements(v_new_payments) payment(value);
        IF v_paid>(p_new_row->>'amount')::numeric THEN RETURN false; END IF;
      ELSIF v_old_payment IS DISTINCT FROM v_new_payment THEN
        -- Posted payment rows are immutable. Correct them with the existing reversal flow.
        RETURN false;
      END IF;
    END LOOP;

    -- Removing a personal payment is a reversal and needs the separate undo grant.
    FOR v_old_payment IN
      SELECT value FROM jsonb_array_elements(v_old_payments)
      WHERE value->>'payerType'='personal'
    LOOP
      SELECT value INTO v_new_payment FROM jsonb_array_elements(v_new_payments)
        WHERE value->>'id'=v_old_payment->>'id' LIMIT 1;
      IF v_new_payment IS NULL AND (
          NOT coalesce((p_permissions->'cash.partners.view')='true'::jsonb,false)
          OR NOT coalesce((p_permissions->'cash.partners.undo')='true'::jsonb,false)
        ) THEN RETURN false; END IF;
    END LOOP;
  END IF;

  RETURN public.rehber_collection_operation_allowed_v130(
    p_key,p_operation,p_old_row,p_new_row,p_old_state,p_new_state,p_role,p_permissions
  );
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) FROM public,anon,authenticated;
REVOKE ALL ON FUNCTION public.rehber_collection_operation_allowed_v130(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) FROM public,anon,authenticated;

-- Keep the asset's paid amount for balance calculations, but redact the person's identity
-- and free text (including partnerId) for staff who can see cash records but not personal-account records.
ALTER FUNCTION public.rehber_permission_view(jsonb,jsonb,public.member_role)
  RENAME TO rehber_permission_view_v130;
CREATE FUNCTION public.rehber_permission_view(p_state jsonb,p_permissions jsonb,p_role public.member_role)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_state jsonb;
  v_rows jsonb;
BEGIN
  v_state:=public.rehber_permission_view_v130(p_state,p_permissions,p_role);
  IF p_role<>'admin' AND NOT coalesce((p_permissions->'cash.partners.view')='true'::jsonb,false) THEN
    SELECT coalesce(jsonb_agg(
      CASE WHEN jsonb_typeof(asset.value->'payments')='array' THEN
        jsonb_set(asset.value,'{payments}',coalesce((
          SELECT jsonb_agg(
            CASE WHEN payment.value->>'payerType'='personal'
              THEN jsonb_build_object('date',payment.value->'date','amount',payment.value->'amount','payerType','personal','accountId','')
              ELSE payment.value END
            ORDER BY payment.ordinality
          )
          FROM jsonb_array_elements(asset.value->'payments') WITH ORDINALITY AS payment(value,ordinality)
        ),'[]'::jsonb),true)
      ELSE asset.value END
      ORDER BY asset.ordinality
    ),'[]'::jsonb)
    INTO v_rows
    FROM jsonb_array_elements(coalesce(v_state->'fixedAssets','[]'::jsonb)) WITH ORDINALITY AS asset(value,ordinality);
    v_state:=jsonb_set(coalesce(v_state,'{}'::jsonb),'{fixedAssets}',coalesce(v_rows,'[]'::jsonb),true);
  END IF;
  RETURN v_state;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_permission_view(jsonb,jsonb,public.member_role) FROM public,anon,authenticated;
REVOKE ALL ON FUNCTION public.rehber_permission_view_v130(jsonb,jsonb,public.member_role) FROM public,anon,authenticated;

COMMIT;
