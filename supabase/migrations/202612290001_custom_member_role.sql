-- Separate role for individually permissioned staff. Keep this enum change in
-- its own migration so PostgreSQL commits it before later migrations use it.
alter type public.member_role add value if not exists 'custom';
