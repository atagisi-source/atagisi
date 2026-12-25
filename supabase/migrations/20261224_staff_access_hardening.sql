-- Revoke direct membership reads. Application data access is through the
-- authenticated, organization-scoped SECURITY DEFINER RPCs.
begin;

revoke select on table public.organization_members from public, anon, authenticated;

commit;
