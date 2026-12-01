CREATE FUNCTION public.dashboard_staff_roles()
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT jsonb_build_object('verification_admin',private.is_admin(),'safety_admin',private.is_safety_admin());
$$;

REVOKE ALL ON FUNCTION public.dashboard_staff_roles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_staff_roles() TO authenticated;
