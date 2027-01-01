-- Allow the authenticated administrator to edit only their own visible name.
-- No account, role, permission, contact, workspace, or historical data is changed.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE FUNCTION public.update_rehber_own_display_name(p_display_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_org_id uuid;
  v_role public.member_role;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Yönetici oturumu gerekli.';
  END IF;

  SELECT m.organization_id, m.role
    INTO v_org_id, v_role
  FROM public.organization_members AS m
  WHERE m.user_id = v_user_id
  ORDER BY m.created_at
  LIMIT 1
  FOR UPDATE;

  IF v_org_id IS NULL OR v_role IS DISTINCT FROM 'admin'::public.member_role THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Yalnız yönetici kendi görünen adını değiştirebilir.';
  END IF;
  IF p_display_name IS NULL
     OR pg_catalog.btrim(p_display_name) = ''
     OR pg_catalog.length(pg_catalog.btrim(p_display_name)) > 120 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Ad soyad boş olamaz ve 120 karakteri aşamaz.';
  END IF;

  UPDATE public.organization_members AS m
  SET display_name = pg_catalog.btrim(p_display_name)
  WHERE m.organization_id = v_org_id
    AND m.user_id = v_user_id
    AND m.role = 'admin'::public.member_role;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Yönetici üyeliği bulunamadı.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_rehber_own_display_name(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_rehber_own_display_name(text) TO authenticated;

COMMIT;
