create function brisk_private.studio_owner_name_actor()
returns uuid language plpgsql stable security invoker set search_path = pg_catalog as $$
declare actor uuid := brisk_private.google_onboarding_actor();
begin
  if not exists (
    select from auth.users u join brisk_private.google_signup_test_users t on t.email = lower(u.email)
    where u.id = actor
  ) then
    raise exception 'Account is not enrolled for Studio setup' using errcode = '42501';
  end if;
  return actor;
end
$$;
revoke all on function brisk_private.studio_owner_name_actor() from public, anon, authenticated, service_role;

create function brisk_api.read_studio_owner_name()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare actor uuid := brisk_private.studio_owner_name_actor();
begin
  return jsonb_build_object('confirmed', exists (
    select from brisk.operations
      where studio_id is null and actor_id = actor
        and operation_kind = 'onboarding.name.save' and idempotency_key = 'brisk-onboarding-owner-name-v1'
        and completed_at is not null
  ));
end
$$;

create function brisk_api.save_studio_owner_name(p_name text)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.studio_owner_name_actor();
  confirmed_name text := btrim(p_name);
  operation record;
begin
  if confirmed_name is null or char_length(confirmed_name) not between 1 and 100
    or confirmed_name ~ '^[[:space:]]*$' or confirmed_name ~ '[[:cntrl:]]' then
    raise exception 'Enter a name of up to 100 characters' using errcode = '22023';
  end if;
  -- The existing immutable, actor-scoped operations ledger also covers this
  -- account action before the actor has a Studio for a Studio audit event.
  select * into operation from brisk_private.claim_operation(null, 'onboarding.name.save',
    'brisk-onboarding-owner-name-v1', jsonb_build_object('name', confirmed_name));
  if operation.replayed then return operation.prior_result; end if;

  update brisk.profiles set display_name = confirmed_name where user_id = actor;
  if not found then raise exception 'Profile unavailable' using errcode = '42501'; end if;
  return brisk_private.complete_operation(operation.operation_id, '{"confirmed":true}'::jsonb);
end
$$;

create function brisk_test_api.read_studio_owner_name()
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
  select brisk_api.read_studio_owner_name()
$$;

create function brisk_test_api.save_studio_owner_name(p_name text)
returns jsonb language sql volatile security invoker set search_path = pg_catalog as $$
  select brisk_api.save_studio_owner_name(p_name)
$$;

revoke all on function brisk_api.read_studio_owner_name(), brisk_api.save_studio_owner_name(text),
  brisk_test_api.read_studio_owner_name(), brisk_test_api.save_studio_owner_name(text) from public, anon, authenticated, service_role;
grant execute on function brisk_api.read_studio_owner_name(), brisk_api.save_studio_owner_name(text),
  brisk_test_api.read_studio_owner_name(), brisk_test_api.save_studio_owner_name(text) to authenticated;
