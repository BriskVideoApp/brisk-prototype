-- Empty by default. Enable the Auth hook before opening registrations for the
-- isolated Google pilot, then enrol only the explicitly authorised addresses.
create table brisk_private.google_signup_test_users (
  email text primary key check (email = lower(btrim(email)) and position('@' in email) > 1)
);
alter table brisk_private.google_signup_test_users enable row level security;
revoke all on brisk_private.google_signup_test_users from public, anon, authenticated, service_role, supabase_auth_admin;
grant usage on schema brisk_private to supabase_auth_admin;
grant select on brisk_private.google_signup_test_users to supabase_auth_admin;
create policy auth_signup_test_users on brisk_private.google_signup_test_users
  for select to supabase_auth_admin using (true);

create function brisk_private.before_google_signup(event jsonb)
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
  select case
    when event #>> '{user,app_metadata,provider}' = 'google'
      and exists (
        select 1 from brisk_private.google_signup_test_users
        where email = lower(btrim(event #>> '{user,email}'))
      ) then '{}'::jsonb
    else '{"error":{"http_code":403,"message":"This account is not enrolled for Brisk preview sign-up."}}'::jsonb
  end
$$;
revoke all on function brisk_private.before_google_signup(jsonb) from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function brisk_private.before_google_signup(jsonb) to supabase_auth_admin;

create function brisk_private.google_onboarding_actor()
returns uuid language plpgsql stable security invoker set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.current_user_id();
  session_id uuid := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id';
begin
  if not exists (
    select 1 from auth.sessions s
    join auth.users u on u.id = s.user_id
    join auth.identities i on i.user_id = u.id and i.provider = 'google'
    where s.id = session_id and s.user_id = actor and u.email_confirmed_at is not null
      and (s.not_after is null or s.not_after > now())
  ) then
    raise exception 'Active Google account required' using errcode = '42501';
  end if;
  return actor;
end
$$;
revoke all on function brisk_private.google_onboarding_actor() from public, anon, authenticated, service_role;

create function brisk_api.read_first_studio()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.google_onboarding_actor();
  studio uuid;
  studio_name text;
begin
  select (result->>'studio_id')::uuid into studio from brisk.operations
    where studio_id is null and actor_id = actor and operation_kind = 'studio.create'
      and idempotency_key = 'brisk-google-studio-onboarding-v1';
  if studio is null then return null; end if;
  if not brisk_private.is_studio_admin(studio, actor) then
    raise exception 'Active Studio Admin access required' using errcode = '42501';
  end if;
  select name into strict studio_name from brisk.studios where id = studio;
  return jsonb_build_object('studio_id', studio, 'name', studio_name);
end
$$;

create function brisk_api.create_first_studio(p_name text)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.google_onboarding_actor();
  studio_name text := btrim(p_name);
  existing jsonb;
begin
  if studio_name is null or char_length(studio_name) not between 1 and 100
    or studio_name ~ '^[[:space:]]*$' or studio_name ~ '[[:cntrl:]]' then
    raise exception 'Enter a Studio name of up to 100 characters' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('first-brisk-studio:' || actor::text, 0));
  existing := brisk_api.read_first_studio();
  if existing is not null then return existing; end if;

  if not exists (
    select 1 from auth.users u join brisk_private.google_signup_test_users a on a.email = lower(u.email)
    where u.id = actor for key share of a
  ) or exists (select 1 from brisk.studio_memberships where user_id = actor)
    or exists (select 1 from brisk.client_memberships where user_id = actor) then
    raise exception 'Account is not eligible for first Studio setup' using errcode = '42501';
  end if;

  perform brisk_api.create_studio(studio_name, 'brisk-google-studio-onboarding-v1');
  return brisk_api.read_first_studio();
end
$$;

create function brisk_test_api.read_first_studio()
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
  select brisk_api.read_first_studio()
$$;

create function brisk_test_api.create_first_studio(p_name text)
returns jsonb language sql volatile security invoker set search_path = pg_catalog as $$
  select brisk_api.create_first_studio(p_name)
$$;

revoke all on function brisk_api.read_first_studio(), brisk_api.create_first_studio(text),
  brisk_test_api.read_first_studio(), brisk_test_api.create_first_studio(text) from public, anon, authenticated, service_role;
grant execute on function brisk_api.read_first_studio(), brisk_api.create_first_studio(text),
  brisk_test_api.read_first_studio(), brisk_test_api.create_first_studio(text) to authenticated;
