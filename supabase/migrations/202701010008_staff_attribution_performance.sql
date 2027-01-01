-- Opt-in staff attribution and manager-only performance access.
-- No historical assignment or permission backfill is performed.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER FUNCTION public.rehber_effective_permissions(public.member_role,jsonb)
  RENAME TO rehber_effective_permissions_v116;
CREATE FUNCTION public.rehber_effective_permissions(p_role public.member_role,p_overrides jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_base jsonb:=public.rehber_effective_permissions_v116(p_role,p_overrides); v_view boolean; v_manage boolean; v_performance boolean;
BEGIN
  IF p_role='admin' THEN
    RETURN v_base||jsonb_build_object('staff.attribution.view',true,'staff.attribution.manage',true,'reports.performance.view',true);
  END IF;
  v_view:=coalesce((p_overrides->'staff.attribution.view')='true'::jsonb,false)
    AND coalesce((v_base->'reports.view')='true'::jsonb,false);
  v_manage:=v_view AND coalesce((p_overrides->'staff.attribution.manage')='true'::jsonb,false)
    AND (public.rehber_can_write_operation(p_role,v_base,'sales','create')
      OR public.rehber_can_write_operation(p_role,v_base,'workorders','create')
      OR public.rehber_can_write_operation(p_role,v_base,'services','create')
      OR public.rehber_can_write_operation(p_role,v_base,'appointments','create')
      OR public.rehber_can_write_operation(p_role,v_base,'sales','edit')
      OR public.rehber_can_write_operation(p_role,v_base,'workorders','edit')
      OR public.rehber_can_write_operation(p_role,v_base,'services','edit')
      OR public.rehber_can_write_operation(p_role,v_base,'appointments','edit'));
  v_performance:=v_view AND coalesce((p_overrides->'reports.performance.view')='true'::jsonb,false);
  RETURN v_base||jsonb_build_object('staff.attribution.view',v_view,'staff.attribution.manage',v_manage,'reports.performance.view',v_performance);
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_effective_permissions(public.member_role,jsonb) FROM public,anon,authenticated;
REVOKE ALL ON FUNCTION public.rehber_effective_permissions_v116(public.member_role,jsonb) FROM public,anon,authenticated;

CREATE FUNCTION public.rehber_v117_permission_payload_valid(p_permissions jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_typeof(p_permissions)='object'
    AND (NOT (p_permissions ? 'staff.attribution.view') OR jsonb_typeof(p_permissions->'staff.attribution.view')='boolean')
    AND (NOT (p_permissions ? 'staff.attribution.manage') OR jsonb_typeof(p_permissions->'staff.attribution.manage')='boolean')
    AND (NOT (p_permissions ? 'reports.performance.view') OR jsonb_typeof(p_permissions->'reports.performance.view')='boolean')
    AND (NOT p_permissions ? '__manualPermissions' OR p_permissions->'__manualPermissions'='true'::jsonb);
$$;
REVOKE ALL ON FUNCTION public.rehber_v117_permission_payload_valid(jsonb) FROM public,anon,authenticated;

-- Existing permission RPCs validate their original allowlist. Keep those checks, then
-- persist only the three new explicit opt-in flags after the old RPC authorizes the admin.
ALTER FUNCTION public.create_rehber_employee_invite(text,text,text,public.member_role,jsonb)
  RENAME TO create_rehber_employee_invite_v116;
CREATE FUNCTION public.create_rehber_employee_invite(p_display_name text,p_email text,p_phone text,p_role public.member_role,p_permissions jsonb)
RETURNS TABLE(invite_id uuid,invite_code text,expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_row record; v_permissions jsonb:=coalesce(p_permissions,'{}'::jsonb)||jsonb_build_object('__manualPermissions',true);
BEGIN
  IF NOT public.rehber_v117_permission_payload_valid(v_permissions) THEN RAISE EXCEPTION USING errcode='22023',message='Personel izinleri geçersiz.'; END IF;
  FOR v_row IN SELECT * FROM public.create_rehber_employee_invite_v116(p_display_name,p_email,p_phone,p_role,v_permissions-ARRAY['staff.attribution.view','staff.attribution.manage','reports.performance.view']) LOOP
    UPDATE public.employee_invites SET permissions=v_permissions WHERE id=v_row.invite_id;
    RETURN QUERY SELECT v_row.invite_id,v_row.invite_code,v_row.expires_at;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.create_rehber_employee_invite(text,text,text,public.member_role,jsonb) FROM public,anon;
REVOKE ALL ON FUNCTION public.create_rehber_employee_invite_v116(text,text,text,public.member_role,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_rehber_employee_invite(text,text,text,public.member_role,jsonb) TO authenticated;

ALTER FUNCTION public.update_rehber_employee_permissions(uuid,jsonb)
  RENAME TO update_rehber_employee_permissions_v116;
CREATE FUNCTION public.update_rehber_employee_permissions(p_user_id uuid,p_permissions jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_org_id uuid; v_role public.member_role; v_permissions jsonb:=coalesce(p_permissions,'{}'::jsonb)||jsonb_build_object('__manualPermissions',true);
BEGIN
  IF NOT public.rehber_v117_permission_payload_valid(v_permissions) THEN RAISE EXCEPTION USING errcode='22023',message='Personel izinleri geçersiz.'; END IF;
  PERFORM public.update_rehber_employee_permissions_v116(p_user_id,v_permissions-ARRAY['staff.attribution.view','staff.attribution.manage','reports.performance.view']);
  SELECT m.organization_id,m.role INTO v_org_id,v_role FROM public.organization_members m WHERE m.user_id=auth.uid() ORDER BY m.created_at LIMIT 1;
  IF v_org_id IS NULL OR v_role<>'admin' THEN RAISE EXCEPTION USING errcode='42501',message='Personel izinlerini yalnız yönetici değiştirebilir.'; END IF;
  UPDATE public.organization_members SET permissions=v_permissions WHERE organization_id=v_org_id AND user_id=p_user_id AND role='custom';
  IF NOT FOUND THEN RAISE EXCEPTION USING errcode='P0002',message='Aynı kuruluşta özel personel hesabı bulunamadı.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.update_rehber_employee_permissions(uuid,jsonb) FROM public,anon;
REVOKE ALL ON FUNCTION public.update_rehber_employee_permissions_v116(uuid,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_rehber_employee_permissions(uuid,jsonb) TO authenticated;

ALTER FUNCTION public.update_rehber_invite_permissions(uuid,jsonb)
  RENAME TO update_rehber_invite_permissions_v116;
CREATE FUNCTION public.update_rehber_invite_permissions(p_invite_id uuid,p_permissions jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_org_id uuid; v_role public.member_role; v_permissions jsonb:=coalesce(p_permissions,'{}'::jsonb)||jsonb_build_object('__manualPermissions',true);
BEGIN
  IF NOT public.rehber_v117_permission_payload_valid(v_permissions) THEN RAISE EXCEPTION USING errcode='22023',message='Personel izinleri geçersiz.'; END IF;
  PERFORM public.update_rehber_invite_permissions_v116(p_invite_id,v_permissions-ARRAY['staff.attribution.view','staff.attribution.manage','reports.performance.view']);
  SELECT m.organization_id,m.role INTO v_org_id,v_role FROM public.organization_members m WHERE m.user_id=auth.uid() ORDER BY m.created_at LIMIT 1;
  IF v_org_id IS NULL OR v_role<>'admin' THEN RAISE EXCEPTION USING errcode='42501',message='Davet izinlerini yalnız yönetici değiştirebilir.'; END IF;
  UPDATE public.employee_invites SET permissions=v_permissions WHERE id=p_invite_id AND organization_id=v_org_id AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>pg_catalog.now();
  IF NOT FOUND THEN RAISE EXCEPTION USING errcode='P0002',message='Aynı kuruluşta bekleyen davet bulunamadı.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.update_rehber_invite_permissions(uuid,jsonb) FROM public,anon;
REVOKE ALL ON FUNCTION public.update_rehber_invite_permissions_v116(uuid,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_rehber_invite_permissions(uuid,jsonb) TO authenticated;

CREATE FUNCTION public.rehber_v117_attribution_valid(p_org_id uuid,p_attribution jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id text; v_percent numeric; v_sum numeric:=0; v_seen text[]:=ARRAY[]::text[]; v_source text; v_minutes text; v_key text;
BEGIN
  IF p_attribution IS NULL OR jsonb_typeof(p_attribution)<>'object' THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_attribution) AS keys(key) WHERE key NOT IN ('customerSource','soldByStaffId','leadStaffId','responsibleStaffId','performedStaffIds','contributionShares','workMinutes')) THEN RETURN false; END IF;
  IF (p_attribution ? 'customerSource' AND jsonb_typeof(p_attribution->'customerSource') NOT IN ('string','null'))
     OR (p_attribution ? 'leadStaffId' AND jsonb_typeof(p_attribution->'leadStaffId') NOT IN ('string','null'))
     OR (p_attribution ? 'soldByStaffId' AND jsonb_typeof(p_attribution->'soldByStaffId') NOT IN ('string','null'))
     OR (p_attribution ? 'responsibleStaffId' AND jsonb_typeof(p_attribution->'responsibleStaffId') NOT IN ('string','null'))
     OR (p_attribution ? 'workMinutes' AND jsonb_typeof(p_attribution->'workMinutes') NOT IN ('number','null')) THEN RETURN false; END IF;
  v_source:=coalesce(p_attribution->>'customerSource','unknown');
  IF v_source NOT IN ('google','reference','existing_customer','direct','other','unknown') THEN RETURN false; END IF;
  FOREACH v_id IN ARRAY ARRAY[coalesce(p_attribution->>'soldByStaffId',''),coalesce(p_attribution->>'leadStaffId',''),coalesce(p_attribution->>'responsibleStaffId','')] LOOP
    IF v_id<>'' AND NOT EXISTS(SELECT 1 FROM public.organization_members m WHERE m.organization_id=p_org_id AND m.user_id::text=v_id) THEN RETURN false; END IF;
  END LOOP;
  IF jsonb_typeof(coalesce(p_attribution->'performedStaffIds','[]'::jsonb))<>'array'
     OR jsonb_typeof(coalesce(p_attribution->'contributionShares','[]'::jsonb))<>'array' THEN RETURN false; END IF;
  FOR v_id IN SELECT jsonb_array_elements_text(coalesce(p_attribution->'performedStaffIds','[]'::jsonb)) LOOP
    IF v_id=ANY(v_seen) OR NOT EXISTS(SELECT 1 FROM public.organization_members m WHERE m.organization_id=p_org_id AND m.user_id::text=v_id) THEN RETURN false; END IF;
    v_seen:=array_append(v_seen,v_id);
  END LOOP;
  v_seen:=ARRAY[]::text[];
  FOR v_key IN SELECT value::text FROM jsonb_array_elements(coalesce(p_attribution->'contributionShares','[]'::jsonb)) LOOP
    IF jsonb_typeof(v_key::jsonb)<>'object'
      OR EXISTS(SELECT 1 FROM jsonb_object_keys(v_key::jsonb) AS keys(key) WHERE key NOT IN ('staffId','percent'))
      OR jsonb_typeof(v_key::jsonb->'staffId')<>'string'
      OR jsonb_typeof(v_key::jsonb->'percent')<>'number' THEN RETURN false; END IF;
  END LOOP;
  FOR v_id,v_percent IN SELECT row.value->>'staffId',(row.value->>'percent')::numeric FROM jsonb_array_elements(coalesce(p_attribution->'contributionShares','[]'::jsonb)) row(value) LOOP
    IF v_id IS NULL OR v_id=ANY(v_seen) OR v_percent IS NULL OR v_percent<=0 OR v_percent>100 OR NOT EXISTS(SELECT 1 FROM public.organization_members m WHERE m.organization_id=p_org_id AND m.user_id::text=v_id) THEN RETURN false; END IF;
    v_seen:=array_append(v_seen,v_id);v_sum:=v_sum+v_percent;
  END LOOP;
  IF cardinality(v_seen)>0 AND round(v_sum,2)<>100 THEN RETURN false; END IF;
  v_minutes:=nullif(p_attribution->>'workMinutes','');
  IF v_minutes IS NOT NULL AND (v_minutes !~ '^[0-9]{1,6}$' OR v_minutes::integer>100000) THEN RETURN false; END IF;
  RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_v117_attribution_valid(uuid,jsonb) FROM public,anon,authenticated;

ALTER FUNCTION public.rehber_permission_view(jsonb,jsonb,public.member_role)
  RENAME TO rehber_permission_view_v116;
CREATE FUNCTION public.rehber_permission_view(p_state jsonb,p_permissions jsonb,p_role public.member_role)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_state jsonb:=public.rehber_permission_view_v116(p_state,p_permissions,p_role); v_key text; v_rows jsonb;
BEGIN
  IF p_role='admin' OR coalesce((p_permissions->'staff.attribution.view')='true'::jsonb,false) THEN RETURN v_state; END IF;
  FOREACH v_key IN ARRAY ARRAY['sales','workOrders','services','appointments','warrantyCases'] LOOP
    SELECT coalesce(jsonb_agg(value-'attribution'-'attributionHistory'-'createdByUserId'-'createdAt'-'updatedByUserId'), '[]'::jsonb)
      INTO v_rows FROM jsonb_array_elements(case when jsonb_typeof(v_state->v_key)='array' then v_state->v_key else '[]'::jsonb end);
    v_state:=jsonb_set(v_state,ARRAY[v_key],v_rows,true);
  END LOOP;
  RETURN v_state;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_permission_view(jsonb,jsonb,public.member_role) FROM public,anon,authenticated;

ALTER FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb)
  RENAME TO rehber_collection_operation_allowed_v116;
CREATE FUNCTION public.rehber_collection_operation_allowed(p_key text,p_operation text,p_old_row jsonb,p_new_row jsonb,p_old_state jsonb,p_new_state jsonb,p_role public.member_role,p_permissions jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_base boolean; v_org_id uuid; v_attr jsonb;
BEGIN
  v_base:=public.rehber_collection_operation_allowed_v116(p_key,p_operation,p_old_row,p_new_row,p_old_state,p_new_state,p_role,p_permissions);
  IF p_key NOT IN ('sales','workOrders','services','appointments') OR p_new_row IS NULL
     OR p_new_row->'attribution' IS NULL OR p_new_row->'attribution'='null'::jsonb
     OR p_old_row->'attribution' IS NOT DISTINCT FROM p_new_row->'attribution' THEN RETURN v_base; END IF;
  IF p_role<>'admin' AND NOT coalesce((p_permissions->'staff.attribution.manage')='true'::jsonb,false) THEN RETURN false; END IF;
  SELECT m.organization_id INTO v_org_id FROM public.organization_members m WHERE m.user_id=auth.uid() ORDER BY m.created_at LIMIT 1;
  v_attr:=p_new_row->'attribution';
  IF v_org_id IS NULL OR NOT public.rehber_v117_attribution_valid(v_org_id,v_attr) THEN RETURN false; END IF;
  RETURN v_base;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_collection_operation_allowed(text,text,jsonb,jsonb,jsonb,jsonb,public.member_role,jsonb) FROM public,anon,authenticated;

-- The lookup contains only active organization membership IDs and display names.
CREATE FUNCTION public.list_rehber_attribution_staff()
RETURNS TABLE(user_id uuid,display_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_org_id uuid; v_permissions jsonb;
BEGIN
  SELECT m.organization_id,public.rehber_effective_permissions(m.role,m.permissions) INTO v_org_id,v_permissions
    FROM public.organization_members m WHERE m.user_id=auth.uid() ORDER BY m.created_at LIMIT 1;
  IF v_org_id IS NULL OR NOT coalesce((v_permissions->'staff.attribution.view')='true'::jsonb,false) THEN
    RAISE EXCEPTION USING errcode='42501',message='Personel atama listesini görme yetkiniz yok.';
  END IF;
  RETURN QUERY SELECT m.user_id,pg_catalog.btrim(m.display_name)::text
    FROM public.organization_members m
    WHERE m.organization_id=v_org_id AND pg_catalog.btrim(coalesce(m.display_name,''))<>''
    ORDER BY pg_catalog.lower(m.display_name),m.user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.list_rehber_attribution_staff() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.list_rehber_attribution_staff() TO authenticated;

-- Stamp actor/time on writes, preserve attribution for users without the explicit flag,
-- and append server-authored changes. Membership rows are the active staff roster.
CREATE FUNCTION public.rehber_validate_attribution_invariants()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid:=auth.uid(); v_role public.member_role; v_permissions jsonb; v_name text; v_manage boolean;
  v_key text; v_rows jsonb; v_row jsonb; v_old_row jsonb; v_old_rows jsonb; v_id text; v_can_view boolean;
  v_old_attr jsonb; v_new_attr jsonb; v_history jsonb; v_reason text; v_changed boolean; v_record_changed boolean; v_status_key text; v_status text;
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  SELECT m.role,public.rehber_effective_permissions(m.role,m.permissions),m.display_name
    INTO v_role,v_permissions,v_name FROM public.organization_members m
    WHERE m.organization_id=NEW.organization_id AND m.user_id=v_uid LIMIT 1;
  IF v_role IS NULL THEN RAISE EXCEPTION USING errcode='42501',message='Personel atama kaydı aynı kuruluşun oturum açmış üyesine bağlı olmalı.'; END IF;
  v_manage:=v_role='admin' OR coalesce((v_permissions->'staff.attribution.manage')='true'::jsonb,false);
  FOREACH v_key IN ARRAY ARRAY['sales','workOrders','services','appointments','warrantyCases'] LOOP
    v_can_view:=CASE v_key WHEN 'sales' THEN coalesce((v_permissions->'sales.view')='true'::jsonb,false)
      WHEN 'workOrders' THEN coalesce((v_permissions->'workorders.view')='true'::jsonb,false)
      WHEN 'services' THEN coalesce((v_permissions->'services.view')='true'::jsonb,false)
      WHEN 'appointments' THEN coalesce((v_permissions->'appointments.view')='true'::jsonb,false)
      WHEN 'warrantyCases' THEN coalesce((v_permissions->'warranty.view')='true'::jsonb,false) ELSE false END;
    v_old_rows:='[]'::jsonb;
    IF TG_OP='UPDATE' AND jsonb_typeof(OLD.state->v_key)='array' THEN v_old_rows:=OLD.state->v_key; END IF;
    v_rows:=case when jsonb_typeof(NEW.state->v_key)='array' then NEW.state->v_key else '[]'::jsonb end;
    -- Iterate explicitly so each row is compared and stamped against its old counterpart.
    v_rows:='[]'::jsonb;
    FOR v_row IN SELECT value FROM jsonb_array_elements(case when jsonb_typeof(NEW.state->v_key)='array' then NEW.state->v_key else '[]'::jsonb end) LOOP
      v_id:=coalesce(v_row->>'id','');v_old_row:=NULL;
      IF TG_OP='UPDATE' AND v_id<>'' THEN SELECT value INTO v_old_row FROM jsonb_array_elements(v_old_rows) WHERE value->>'id'=v_id LIMIT 1; END IF;
      v_old_attr:=nullif(v_old_row->'attribution','null'::jsonb);
      v_new_attr:=nullif(v_row->'attribution','null'::jsonb);
      IF v_new_attr IS NULL THEN v_new_attr:=v_old_attr; END IF;
      IF NOT v_manage THEN v_new_attr:=v_old_attr; END IF;
      IF v_manage AND v_new_attr IS NOT NULL AND NOT public.rehber_v117_attribution_valid(NEW.organization_id,v_new_attr) THEN
        RAISE EXCEPTION USING errcode='23514',message='Atama aynı kuruluşun etkin personeline ve geçerli ekip paylarına bağlı olmalı.';
      END IF;
      v_changed:=v_old_row IS NOT NULL AND v_old_attr IS DISTINCT FROM v_new_attr;
      v_record_changed:=v_old_row IS NULL OR (v_row-ARRAY['attribution','attributionHistory','createdByUserId','createdAt','updatedByUserId','updatedAt','stageHistory','statusHistory']) IS DISTINCT FROM (v_old_row-ARRAY['attribution','attributionHistory','createdByUserId','createdAt','updatedByUserId','updatedAt','stageHistory','statusHistory']) OR v_changed;
      v_history:=coalesce(v_old_row->'attributionHistory','[]'::jsonb);
      IF v_changed THEN
        v_reason:=coalesce((SELECT history.value->>'reason'
          FROM jsonb_array_elements(case when jsonb_typeof(v_row->'attributionHistory')='array' then v_row->'attributionHistory' else '[]'::jsonb end)
            WITH ORDINALITY AS history(value,ordinality)
          ORDER BY history.ordinality DESC LIMIT 1),'');
        IF v_old_attr IS NOT NULL AND pg_catalog.btrim(v_reason)='' THEN RAISE EXCEPTION USING errcode='22023',message='Atama değişikliği için açıklama gerekli.'; END IF;
        v_history:=v_history||jsonb_build_array(jsonb_build_object('before',v_old_attr,'after',v_new_attr,'reason',pg_catalog.left(pg_catalog.btrim(v_reason),240),'actorId',v_uid,'at',pg_catalog.now()));
      END IF;
      IF v_new_attr IS NOT NULL THEN v_row:=v_row||jsonb_build_object('attribution',v_new_attr,'attributionHistory',v_history); ELSE v_row:=v_row-'attribution'-'attributionHistory'; END IF;
      IF v_old_row IS NULL THEN
        v_row:=v_row||jsonb_build_object('createdByUserId',v_uid,'createdAt',pg_catalog.now(),'updatedByUserId',v_uid,'updatedAt',pg_catalog.now());
        v_status_key:=CASE WHEN v_key IN ('appointments','warrantyCases') THEN 'status' WHEN v_key IN ('workOrders','services') THEN 'stage' ELSE '' END;
        v_status:=CASE WHEN v_status_key<>'' THEN v_row->>v_status_key ELSE NULL END;
        IF v_status IS NOT NULL AND v_key<>'warrantyCases' THEN v_row:=v_row||jsonb_build_object(CASE WHEN v_key='appointments' THEN 'statusHistory' ELSE 'stageHistory' END,jsonb_build_array(jsonb_build_object(v_status_key,v_status,'at',pg_catalog.now(),'actorId',v_uid,'actor',v_name))); END IF;
      ELSE
        IF v_record_changed THEN v_row:=v_row||jsonb_build_object('createdByUserId',v_old_row->'createdByUserId','createdAt',v_old_row->'createdAt','updatedByUserId',to_jsonb(v_uid::text),'updatedAt',to_jsonb(pg_catalog.now()));
        ELSE v_row:=v_row||jsonb_build_object('createdByUserId',v_old_row->'createdByUserId','createdAt',v_old_row->'createdAt','updatedByUserId',v_old_row->'updatedByUserId','updatedAt',v_old_row->'updatedAt'); END IF;
        -- Preserve the exact legacy shape too: absent/unknown creator fields stay absent.
        IF v_old_row ? 'createdByUserId' THEN v_row:=jsonb_set(v_row,'{createdByUserId}',v_old_row->'createdByUserId',true); ELSE v_row:=v_row-'createdByUserId'; END IF;
        IF v_old_row ? 'createdAt' THEN v_row:=jsonb_set(v_row,'{createdAt}',v_old_row->'createdAt',true); ELSE v_row:=v_row-'createdAt'; END IF;
        v_status_key:=CASE WHEN v_key='appointments' THEN 'status' WHEN v_key IN ('workOrders','services') THEN 'stage' ELSE '' END;
        IF v_record_changed AND v_status_key<>'' AND v_old_row->>v_status_key IS DISTINCT FROM v_row->>v_status_key THEN
          v_history:=coalesce(v_old_row->CASE WHEN v_key='appointments' THEN 'statusHistory' ELSE 'stageHistory' END,'[]'::jsonb);
          v_history:=v_history||jsonb_build_array(jsonb_build_object(v_status_key,v_row->>v_status_key,'at',pg_catalog.now(),'actorId',v_uid,'actor',v_name));
          v_row:=v_row||jsonb_build_object(CASE WHEN v_key='appointments' THEN 'statusHistory' ELSE 'stageHistory' END,v_history);
        ELSE
          v_row:=v_row||jsonb_build_object(CASE WHEN v_key='appointments' THEN 'statusHistory' ELSE 'stageHistory' END,coalesce(v_old_row->CASE WHEN v_key='appointments' THEN 'statusHistory' ELSE 'stageHistory' END,v_row->CASE WHEN v_key='appointments' THEN 'statusHistory' ELSE 'stageHistory' END,'[]'::jsonb));
        END IF;
      END IF;
      v_rows:=v_rows||jsonb_build_array(v_row);
    END LOOP;
    -- Keep records hidden from this user's module projection. Non-manager writes cannot change attributions.
    IF TG_OP='UPDATE' AND NOT v_can_view THEN
      FOR v_old_row IN SELECT value FROM jsonb_array_elements(v_old_rows) LOOP
        IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_rows) current_row WHERE current_row->>'id'=v_old_row->>'id') THEN
          v_rows:=v_rows||jsonb_build_array(v_old_row);
        END IF;
      END LOOP;
    END IF;
    NEW.state:=jsonb_set(NEW.state,ARRAY[v_key],v_rows,true);
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.rehber_validate_attribution_invariants() FROM public,anon,authenticated;
DROP TRIGGER IF EXISTS trg_rehber_attribution_invariants ON public.rehber_workspace_state;
CREATE TRIGGER trg_rehber_attribution_invariants BEFORE INSERT OR UPDATE OF state ON public.rehber_workspace_state
  FOR EACH ROW EXECUTE FUNCTION public.rehber_validate_attribution_invariants();

COMMIT;
