-- Resolve only the requested Studio using the regular workspace membership.
create function brisk_test_api.read_member_studio_work_setup(p_studio uuid)
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'studio', jsonb_build_object('studio_id', s.id, 'name', s.name),
    'finished', true,
    'profile', o.profile,
    'first_client', case when c.id is not null then jsonb_build_object('id', c.id, 'name', c.name) end
  )
  from brisk.studios s
  join brisk_private.studio_onboarding o on o.studio_id = s.id and o.finished_at is not null
  left join brisk.client_companies c on c.studio_id = s.id and c.id = o.first_client_id
  where s.id = p_studio and brisk_private.is_studio_staff(s.id)
$$;

revoke all on function brisk_test_api.read_member_studio_work_setup(uuid) from public, anon, authenticated, service_role;
grant execute on function brisk_test_api.read_member_studio_work_setup(uuid) to authenticated;
