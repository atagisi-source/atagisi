-- Resolve the OUT-column/constraint-target name clash when accepting an invite.
begin;

create or replace function public.accept_rehber_employee_invite(p_code uuid)
returns table(organization_id uuid,organization_name text,employee_role public.member_role,display_name text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_invite public.employee_invites%rowtype;
  v_email text:=pg_catalog.lower(coalesce(auth.jwt()->>'email',''));
begin
  if auth.uid() is null then
    raise exception using errcode='42501',message='Önce personel hesabında oturum açın.';
  end if;
  if not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null) then
    raise exception using errcode='42501',message='Personel davetini etkinleştirmek için e-posta adresinizi doğrulayın.';
  end if;

  select i.* into v_invite
  from public.employee_invites i
  where i.invite_code=p_code
  for update;
  if not found or v_invite.revoked_at is not null or v_invite.accepted_at is not null or v_invite.expires_at<=pg_catalog.now() then
    raise exception using errcode='22023',message='Davet bağlantısı geçersiz, süresi dolmuş veya kullanılmış.';
  end if;
  if v_email='' or v_email<>pg_catalog.lower(v_invite.email) then
    raise exception using errcode='42501',message='Davet farklı bir e-posta adresi için oluşturulmuş.';
  end if;

  insert into public.organization_members(organization_id,user_id,role,display_name,phone,permissions)
    values(v_invite.organization_id,auth.uid(),v_invite.role,v_invite.display_name,v_invite.phone,v_invite.permissions)
    on conflict on constraint organization_members_pkey do nothing;
  update public.employee_invites i
    set accepted_at=pg_catalog.now(),accepted_user_id=auth.uid()
    where i.id=v_invite.id;
  return query
    select o.id,o.name,v_invite.role,v_invite.display_name
    from public.organizations o
    where o.id=v_invite.organization_id;
end;
$$;

revoke all on function public.accept_rehber_employee_invite(uuid) from public,anon;
grant execute on function public.accept_rehber_employee_invite(uuid) to authenticated;

commit;
