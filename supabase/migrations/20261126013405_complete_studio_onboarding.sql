create table brisk_private.studio_onboarding (
  studio_id uuid primary key references brisk.studios(id),
  profile jsonb not null,
  first_client_id uuid,
  finished_at timestamptz,
  foreign key (studio_id, first_client_id) references brisk.client_companies(studio_id, id),
  check (finished_at is not null or first_client_id is null)
);
alter table brisk_private.studio_onboarding enable row level security;
revoke all on brisk_private.studio_onboarding from public, anon, authenticated, service_role;

create function brisk_private.lock_studio_onboarding(p_studio uuid, p_actor uuid)
returns bigint language plpgsql volatile security invoker set search_path = pg_catalog as $$
declare studio_revision bigint;
begin
  select s.revision into studio_revision from brisk.studios s where s.id = p_studio for update;
  perform from brisk.studio_memberships m where m.studio_id = p_studio and m.user_id = p_actor
    and m.state = 'active' and m.access_level = 'studio_admin' for share;
  if not found then raise exception 'Active Studio Admin access required' using errcode = '42501'; end if;
  return studio_revision;
end
$$;
revoke all on function brisk_private.lock_studio_onboarding(uuid, uuid) from public, anon, authenticated, service_role;

create function brisk_test_api.read_studio_onboarding()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.studio_owner_name_actor();
  studio jsonb := brisk_api.read_first_studio();
  setup brisk_private.studio_onboarding%rowtype;
  first_client jsonb;
begin
  if studio is null then return null; end if;
  select * into setup from brisk_private.studio_onboarding where studio_id = (studio->>'studio_id')::uuid;
  select jsonb_build_object('id', c.id, 'name', c.name) into first_client
    from brisk.client_companies c where c.studio_id = setup.studio_id and c.id = setup.first_client_id;
  return jsonb_build_object('studio', studio, 'profile', setup.profile,
    'finished', setup.finished_at is not null, 'first_client', first_client);
end
$$;

create function brisk_test_api.save_studio_onboarding_profile(p_profile jsonb)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.studio_owner_name_actor();
  studio uuid;
  studio_name text := btrim(p_profile->>'name');
  blurb text := btrim(p_profile->>'description');
  website text := p_profile->>'website';
  logo text := p_profile->>'logo';
  model text := p_profile->>'production_model';
  video_types jsonb := p_profile->'video_types';
  custom_types jsonb := p_profile->'custom_video_types';
  operation record;
begin
  if jsonb_typeof(p_profile) is distinct from 'object' or exists (
      select from jsonb_object_keys(p_profile) k where k not in
        ('name','description','website','logo','production_model','video_types','custom_video_types')
    ) or jsonb_typeof(p_profile->'name') is distinct from 'string'
    or jsonb_typeof(p_profile->'description') is distinct from 'string'
    or char_length(studio_name) not between 1 and 100 or studio_name ~ '[[:cntrl:]]'
    or char_length(blurb) not between 1 and 3000
    or (website is not null and (char_length(website) > 2048 or website !~ '^https?://[^/[:space:]@]+\.[^/[:space:]@]+(/[^[:space:]]*)?$'))
    or (logo is not null and (char_length(logo) > 350000 or logo !~ '^data:image/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$'))
    or model is null or model not in ('shoot-and-post', 'post-production-only')
    or jsonb_typeof(video_types) is distinct from 'array' or jsonb_typeof(custom_types) is distinct from 'array' then
    raise exception 'Invalid Studio setup details' using errcode = '22023';
  end if;
  if jsonb_array_length(video_types) > 18 or jsonb_array_length(custom_types) > 20
    or jsonb_array_length(video_types) + jsonb_array_length(custom_types) = 0
    or exists (select from jsonb_array_elements_text(video_types) v where v is null or v not in
      ('AI Video','Animation','Brand Film','Case Study / Testimonial','Commercial / TVC','Documentary','Event','Explainer',
        'Fashion / Lookbook','Internal Comms','Live Action','Music Video','Podcast','Product / Demo','Real Estate',
        'Short-Form / Reels','Training / How To','Wedding / Events'))
    or exists (select from jsonb_array_elements(custom_types) v where jsonb_typeof(v) is distinct from 'object'
      or jsonb_typeof(v->'name') is distinct from 'string' or char_length(btrim(v->>'name')) not between 1 and 100
      or v->>'iconId' is null or v->>'iconId' not in ('bezier-curve','circles-three','file-video','fire-simple','folder',
        'globe','image-square','pen-nib','smiley','users-three') or v - 'name' - 'iconId' <> '{}'::jsonb) then
    raise exception 'Invalid Studio video types' using errcode = '22023';
  end if;
  if (brisk_test_api.read_studio_owner_name()->>'confirmed')::boolean is not true then
    raise exception 'Confirm your name first' using errcode = '42501';
  end if;
  studio := (brisk_api.create_first_studio(studio_name)->>'studio_id')::uuid;
  perform brisk_private.lock_studio_onboarding(studio, actor);
  select * into operation from brisk_private.claim_operation(studio, 'studio.onboarding.profile.save',
    'brisk-studio-onboarding-profile-v1', p_profile);
  if operation.replayed then return brisk_test_api.read_studio_onboarding(); end if;
  insert into brisk_private.studio_onboarding(studio_id, profile) values (studio, p_profile);
  update brisk.studios set name = studio_name, revision = revision + 1 where id = studio;
  perform brisk_private.write_audit(studio, null, actor, 'studio.onboarding.profile_saved', 'studio', studio);
  perform brisk_private.complete_operation(operation.operation_id, '{"saved":true}'::jsonb);
  return brisk_test_api.read_studio_onboarding();
end
$$;

create function brisk_test_api.finish_studio_onboarding(p_client_name text)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  actor uuid := brisk_private.studio_owner_name_actor();
  studio uuid := (brisk_api.read_first_studio()->>'studio_id')::uuid;
  client_name text := btrim(p_client_name);
  setup brisk_private.studio_onboarding%rowtype;
  studio_revision bigint;
  client uuid;
begin
  if client_name is not null and (char_length(client_name) not between 1 and 100 or client_name ~ '[[:cntrl:]]') then
    raise exception 'Invalid Client name' using errcode = '22023';
  end if;
  studio_revision := brisk_private.lock_studio_onboarding(studio, actor);
  select * into setup from brisk_private.studio_onboarding where studio_id = studio for update;
  if not found then raise exception 'Save Studio setup first' using errcode = '42501'; end if;
  if setup.first_client_id is not null or (setup.finished_at is not null and client_name is null) then
    return brisk_test_api.read_studio_onboarding();
  end if;
  if client_name is not null then
    client := (brisk_api.create_client_company(studio, client_name, null, studio_revision,
      'brisk-studio-onboarding-first-client-v1')->>'client_company_id')::uuid;
  end if;
  update brisk_private.studio_onboarding set first_client_id = client, finished_at = coalesce(finished_at, clock_timestamp())
    where studio_id = studio;
  if setup.finished_at is null then
    perform brisk_private.write_audit(studio, null, actor, 'studio.onboarding.completed', 'studio', studio,
      jsonb_build_object('client_added', client is not null));
  end if;
  return brisk_test_api.read_studio_onboarding();
end
$$;

revoke all on function brisk_test_api.read_studio_onboarding(), brisk_test_api.save_studio_onboarding_profile(jsonb),
  brisk_test_api.finish_studio_onboarding(text) from public, anon, authenticated, service_role;
grant execute on function brisk_test_api.read_studio_onboarding(), brisk_test_api.save_studio_onboarding_profile(jsonb),
  brisk_test_api.finish_studio_onboarding(text) to authenticated;
