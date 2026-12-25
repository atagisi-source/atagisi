-- Rehber Oto cloud persistence for the current browser application state.
-- Additive migration: existing tables and rows are not changed or removed.

create table if not exists public.rehber_workspace_state (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.rehber_workspace_state enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'rehber_workspace_state' and policyname = 'rehber_workspace_read'
  ) then
    create policy rehber_workspace_read on public.rehber_workspace_state
      for select to authenticated
      using (public.is_org_member(organization_id));
  end if;
end $$;

revoke all on table public.rehber_workspace_state from anon, authenticated;
grant select on table public.rehber_workspace_state to authenticated;

create or replace function public.get_rehber_workspace_state()
returns table (
  organization_id uuid,
  organization_name text,
  revision bigint,
  state jsonb,
  member_role public.member_role
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role public.member_role;
begin
  select m.organization_id, m.role
    into v_org_id, v_role
  from public.organization_members m
  where m.user_id = auth.uid()
  order by m.created_at
  limit 1;

  if v_org_id is null then
    raise exception using errcode = '42501', message = 'Kullanıcının Rehber Oto kuruluş üyeliği yok.';
  end if;

  return query
    select o.id, o.name, coalesce(s.revision, 0), coalesce(s.state, '{}'::jsonb), v_role
    from public.organizations o
    left join public.rehber_workspace_state s on s.organization_id = o.id
    where o.id = v_org_id;
end;
$$;

create or replace function public.save_rehber_workspace_state(p_expected_revision bigint, p_state jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_role public.member_role;
  v_revision bigint;
begin
  select m.organization_id, m.role
    into v_org_id, v_role
  from public.organization_members m
  where m.user_id = auth.uid()
  order by m.created_at
  limit 1;

  if v_org_id is null then
    raise exception using errcode = '42501', message = 'Kullanıcının Rehber Oto kuruluş üyeliği yok.';
  end if;
  if v_role not in ('admin', 'sales', 'service') then
    raise exception using errcode = '42501', message = 'Bu kullanıcı bulut kayıtlarını değiştiremez.';
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    raise exception using errcode = '22023', message = 'Uygulama kaydı geçerli JSON nesnesi olmalı.';
  end if;

  insert into public.rehber_workspace_state (organization_id, state, revision, updated_by)
  values (v_org_id, '{}'::jsonb, 0, auth.uid())
  on conflict (organization_id) do nothing;

  select s.revision into v_revision
  from public.rehber_workspace_state s
  where s.organization_id = v_org_id
  for update;

  if v_revision <> p_expected_revision then
    raise exception using errcode = '40001', message = 'workspace_conflict: Bulut verisi başka bir kullanıcı tarafından güncellendi.';
  end if;

  update public.rehber_workspace_state s
  set state = p_state,
      revision = s.revision + 1,
      updated_at = pg_catalog.now(),
      updated_by = auth.uid()
  where s.organization_id = v_org_id
  returning s.revision into v_revision;

  return v_revision;
end;
$$;

revoke all on function public.get_rehber_workspace_state() from public, anon;
revoke all on function public.save_rehber_workspace_state(bigint, jsonb) from public, anon;
grant execute on function public.get_rehber_workspace_state() to authenticated;
grant execute on function public.save_rehber_workspace_state(bigint, jsonb) to authenticated;
