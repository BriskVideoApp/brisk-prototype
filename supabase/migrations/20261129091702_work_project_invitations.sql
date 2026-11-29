-- Bind native project identifiers to the membership and invitation system.
-- Never use client-submitted team/contact arrays as access grants.
create table brisk_private.work_client_bindings (
  studio_id uuid not null,
  work_id text not null,
  kind text generated always as ('client') stored,
  company_id uuid not null unique,
  primary key (studio_id,work_id),
  foreign key (studio_id,kind,work_id) references brisk_private.studio_work_records on delete cascade,
  foreign key (studio_id,company_id) references brisk.client_companies(studio_id,id)
);
create table brisk_private.work_project_bindings (
  studio_id uuid not null,
  work_id text not null,
  client_work_id text not null,
  kind text generated always as ('project') stored,
  project_id uuid not null unique,
  primary key (studio_id,work_id),
  foreign key (studio_id,kind,work_id) references brisk_private.studio_work_records on delete cascade,
  foreign key (studio_id,client_work_id) references brisk_private.work_client_bindings on delete cascade,
  foreign key (studio_id,project_id) references brisk.projects(studio_id,id)
);
-- The acceptance credential stays server-side. The recipient claims it by signing
-- in to the exact verified address invited, then explicitly accepting.
create table brisk_private.work_invitation_claims (
  invitation_id uuid primary key references brisk.project_invitations(id),
  project_id uuid not null references brisk_private.work_project_bindings(project_id) on delete cascade,
  credential uuid not null default gen_random_uuid()
);
alter table brisk_private.work_client_bindings enable row level security;
alter table brisk_private.work_project_bindings enable row level security;
alter table brisk_private.work_invitation_claims enable row level security;
revoke all on brisk_private.work_client_bindings, brisk_private.work_project_bindings, brisk_private.work_invitation_claims
  from public,anon,authenticated,service_role;

create view brisk_private.invitable_work_projects as
select b.studio_id,b.work_id,b.project_id,p.data
from brisk_private.work_project_bindings b
join brisk_private.studio_work_records p on (p.studio_id,p.kind,p.id)=(b.studio_id,'project',b.work_id)
join brisk_private.studio_work_records c on (c.studio_id,c.kind,c.id)=(b.studio_id,'client',b.client_work_id)
where p.data->>'clientId'=b.client_work_id and p.data->>'status' is distinct from 'Archived'
  and c.data->>'status' is distinct from 'Archived';
revoke all on brisk_private.invitable_work_projects from public,anon,authenticated,service_role;

create function brisk_test_api.invite_work_projects(p_studio uuid,p_projects text[],p_email text,p_role brisk.access_level)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  email text := lower(btrim(p_email));
  actor uuid := brisk_private.current_user_id();
  staff boolean := brisk_private.is_studio_staff(p_studio,actor);
  native_id text; project jsonb; company jsonb; company_id uuid; bound uuid; rev bigint;
  credential uuid; receipt jsonb; prior brisk.project_invitations%rowtype;
begin
  if actor is null or not (staff or exists(select from brisk.client_memberships m
    where m.studio_id=p_studio and m.user_id=actor and m.access_level='client_owner' and m.state='active')) then
    raise exception 'Project invitation permission required' using errcode='42501';
  end if;
  if cardinality(p_projects) is null or cardinality(p_projects) not between 1 and 100
    or email is null or length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or p_role is null or p_role not in ('studio_freelancer','client_user','client_owner') then
    raise exception 'Invalid project invitation' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_studio::text,1));
  for native_id in select distinct unnest(p_projects) loop
    select p.data,c.data into project,company from brisk_private.studio_work_records p
      join brisk_private.studio_work_records c on (c.studio_id,c.kind,c.id)=(p.studio_id,'client',p.data->>'clientId')
      where (p.studio_id,p.kind,p.id)=(p_studio,'project',native_id)
        and p.data->>'status' is distinct from 'Archived' and c.data->>'status' is distinct from 'Archived';
    if not found then raise exception 'Project unavailable' using errcode='42501'; end if;
    select b.project_id into bound from brisk_private.invitable_work_projects b where b.studio_id=p_studio and b.work_id=native_id;
    if not staff and (bound is null or p_role<>'client_user' or not brisk_private.has_project_access(bound)
      or not exists(select from brisk.projects p where p.id=bound and brisk_private.is_client_owner(p.client_company_id))) then
      raise exception 'Project invitation permission required' using errcode='42501';
    end if;
    if bound is null then
      select b.company_id into company_id from brisk_private.work_client_bindings b
        where b.studio_id=p_studio and b.work_id=company->>'id';
      if company_id is null then
        select c.id into company_id from brisk.client_companies c where c.studio_id=p_studio and c.id::text=company->>'id';
        if company_id is null then
          insert into brisk.client_companies(studio_id,name) values(p_studio,company->>'name') returning id into company_id;
        end if;
        insert into brisk_private.work_client_bindings(studio_id,work_id,company_id) values(p_studio,company->>'id',company_id);
      end if;
      insert into brisk.projects(studio_id,client_company_id,name,project_code,created_by)
        values(p_studio,company_id,project->>'name','work-'||gen_random_uuid(),actor) returning id into bound;
      insert into brisk_private.work_project_bindings(studio_id,work_id,client_work_id,project_id)
        values(p_studio,native_id,company->>'id',bound);
    end if;
    select * into prior from brisk.project_invitations i where i.project_id=bound and i.invited_email=email and i.state='pending' for update;
    if found then
      if prior.expires_at>now() then
        if prior.access_level=p_role then continue; end if;
        raise exception 'An invitation with a different role is pending' using errcode='23505';
      end if;
      update brisk.project_invitations set state='expired',revoked_at=now() where id=prior.id;
    end if;
    select revision into rev from brisk.projects where id=bound for update;
    credential := gen_random_uuid();
    receipt := brisk_api.invite_project_member(bound,email,p_role,encode(sha256(convert_to(credential::text,'UTF8')),'hex'),rev,gen_random_uuid()::text);
    insert into brisk_private.work_invitation_claims values((receipt->>'invitation_id')::uuid,bound,credential);
  end loop;
end $$;

create table brisk_private.work_studio_invitations (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references brisk.studios(id),
  email text not null,
  role brisk.access_level not null check(role in ('studio_admin','studio_staff')),
  inviter uuid not null references brisk.profiles(user_id),
  expires_at timestamptz not null default (now()+interval '7 days'),
  accepted_by uuid references brisk.profiles(user_id),
  unique(studio_id,email)
);
alter table brisk_private.work_studio_invitations enable row level security;
revoke all on brisk_private.work_studio_invitations from public,anon,authenticated,service_role;

create function brisk_test_api.invite_work_teammate(p_studio uuid,p_email text,p_role brisk.access_level)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid:=brisk_private.current_user_id();
  address text:=lower(btrim(p_email));
begin
  if not brisk_private.is_studio_staff(p_studio) or p_role is null or p_role not in ('studio_admin','studio_staff')
    or (p_role='studio_admin' and not brisk_private.is_studio_admin(p_studio)) then
    raise exception 'Studio invitation permission required' using errcode='42501';
  end if;
  if address is null or length(address)>254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Invalid address' using errcode='22023';
  end if;
  if exists(select from brisk.studio_memberships m join auth.users u on u.id=m.user_id
    where m.studio_id=p_studio and lower(u.email)=address and m.state='active') then
    raise exception 'Already a member' using errcode='23505';
  end if;
  insert into brisk_private.work_studio_invitations(studio_id,email,role,inviter) values(p_studio,address,p_role,actor)
    on conflict (studio_id,email) do update set id=gen_random_uuid(),role=excluded.role,inviter=actor,expires_at=now()+interval '7 days',accepted_by=null
    where work_studio_invitations.expires_at<=now() or work_studio_invitations.accepted_by is not null;
  if not found and not exists(select from brisk_private.work_studio_invitations where studio_id=p_studio and email=address and role=p_role) then
    raise exception 'A different role is pending' using errcode='23505';
  end if;
end $$;

create view brisk_private.pending_teammates as
select i.* from brisk_private.work_studio_invitations i where accepted_by is null and expires_at>now()
  and brisk_private.is_studio_staff(studio_id,inviter)
  and (role='studio_staff' or brisk_private.is_studio_admin(studio_id,inviter));
revoke all on brisk_private.pending_teammates from public,anon,authenticated,service_role;
create function brisk_private.has_work_invitation(p_email text)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(select from brisk_private.pending_teammates t where t.email=lower(btrim(p_email))) or exists(select from brisk.project_invitations i join brisk_private.work_invitation_claims k on k.invitation_id=i.id
    join brisk_private.invitable_work_projects b on b.project_id=i.project_id
    where i.invited_email=lower(btrim(p_email)) and i.state='pending' and i.expires_at>now())
$$;
revoke all on function brisk_private.has_work_invitation(text) from public,anon,authenticated,service_role;
grant execute on function brisk_private.has_work_invitation(text) to supabase_auth_admin;

create or replace function brisk_private.before_google_signup(event jsonb)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select case when (event #>> '{user,app_metadata,provider}'='google' and exists
      (select from brisk_private.google_signup_test_users where email=lower(btrim(event #>> '{user,email}'))))
    or (event #>> '{user,app_metadata,provider}' in ('google','email') and brisk_private.has_work_invitation(event #>> '{user,email}'))
    then '{}'::jsonb else '{"error":{"http_code":403,"message":"An invitation is required to join Brisk."}}'::jsonb end
$$;

create function brisk_test_api.accept_work_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  teammate brisk_private.work_studio_invitations%rowtype; invite brisk.project_invitations%rowtype; credential uuid; rev bigint;
begin
  select * into teammate from brisk_private.pending_teammates t where t.id=p_invitation
    and brisk_private.verified_invited_user(brisk_private.current_user_id(),t.email) for update;
  if found then
    insert into brisk.studio_memberships(studio_id,user_id,access_level)
      values(teammate.studio_id,brisk_private.current_user_id(),teammate.role)
      on conflict(studio_id,user_id) do update set access_level=excluded.access_level,state='active',revoked_at=null
        where studio_memberships.state='revoked';
    if not found then raise exception 'Already a member' using errcode='23505'; end if;
    update brisk_private.work_studio_invitations set accepted_by=brisk_private.current_user_id() where id=p_invitation;
    perform brisk_private.write_audit(teammate.studio_id,null,brisk_private.current_user_id(),'studio_invitation.accepted','studio_invitation',p_invitation);
    return;
  end if;
  select i.* into invite from brisk.project_invitations i join brisk_private.invitable_work_projects b on b.project_id=i.project_id
    where i.id=p_invitation and brisk_private.verified_invited_user(brisk_private.current_user_id(),i.invited_email);
  if not found then raise exception 'Invitation unavailable' using errcode='42501'; end if;
  select k.credential into strict credential from brisk_private.work_invitation_claims k where k.invitation_id=invite.id;
  select revision into rev from brisk.projects where id=invite.project_id for update;
  if exists(select from brisk.project_invitations i where i.id=invite.id and i.state='accepted'
    and i.accepted_by=brisk_private.current_user_id() and brisk_private.has_project_access(i.project_id)) then return; end if;
  perform brisk_api.accept_project_invitation(credential::text,rev,gen_random_uuid()::text);
end $$;

create function brisk_test_api.invite_project_teammate(p_project uuid,p_email text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare b brisk_private.invitable_work_projects%rowtype;
begin
  select * into b from brisk_private.invitable_work_projects where project_id=p_project;
  if not found or not brisk_private.is_project_client(p_project) or not brisk_private.has_project_access(p_project) then
    raise exception 'Project access required' using errcode='42501';
  end if;
  perform brisk_test_api.invite_work_projects(b.studio_id,array[b.work_id],p_email,'client_user');
end $$;

create function brisk_test_api.read_invited_work()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object(
    'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',s.name,'role',t.role))
      from brisk_private.pending_teammates t join brisk.studios s on s.id=t.studio_id
      where brisk_private.verified_invited_user(brisk_private.current_user_id(),t.email)),'[]') || coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',b.data->>'name','role',i.access_level) order by i.created_at)
      from brisk.project_invitations i join brisk_private.work_invitation_claims k on k.invitation_id=i.id
      join brisk_private.invitable_work_projects b on b.project_id=i.project_id
      where i.state='pending' and i.expires_at>now() and brisk_private.verified_invited_user(brisk_private.current_user_id(),i.invited_email)),'[]'),
    'projects',coalesce((select jsonb_agg(jsonb_build_object('id',b.project_id,'name',b.data->>'name','role',m.access_level,
      'brief',coalesce((select jsonb_object_agg(f.key,f.value->>'value')
        from brisk_private.studio_work_records r cross join lateral jsonb_each(r.data->'fields') f
        where (r.studio_id,r.kind)=(b.studio_id,'brief') and r.data->>'projectId'=b.work_id
          and r.data->>'clientId'=b.data->>'clientId' and f.key in
          ('workingTitle','videoType','description','platform','audience','purpose','feeling','liveFootage','voiceover','callToAction','deadline')
          and jsonb_typeof(f.value->'value')='string' and f.value->>'value'<>''),'{}')) order by b.data->>'name')
      from brisk_private.invitable_work_projects b join brisk.project_memberships m on m.project_id=b.project_id
      where m.user_id=brisk_private.current_user_id() and m.revoked_at is null and brisk_private.has_project_access(b.project_id)),'[]'))
$$;
revoke all on function brisk_test_api.invite_work_projects(uuid,text[],text,brisk.access_level),
  brisk_test_api.invite_project_teammate(uuid,text),brisk_test_api.invite_work_teammate(uuid,text,brisk.access_level),brisk_test_api.accept_work_invitation(uuid),brisk_test_api.read_invited_work() from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.invite_work_projects(uuid,text[],text,brisk.access_level),
  brisk_test_api.invite_project_teammate(uuid,text),brisk_test_api.invite_work_teammate(uuid,text,brisk.access_level),brisk_test_api.accept_work_invitation(uuid),brisk_test_api.read_invited_work() to authenticated;

-- The People and Client Team screens withdraw both unaccepted invitations and
-- accepted project assignments. The whole change succeeds or rolls back.
create function brisk_test_api.change_work_project_access(p_studio uuid,p_client text,p_remove text[],p_email text,p_add text[],p_role brisk.access_level)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
  item record; pending uuid; member_id uuid; rev bigint;
begin
  if not brisk_private.is_studio_staff(p_studio) and not exists(select from brisk.client_memberships m
    join brisk_private.work_client_bindings c on c.company_id=m.client_company_id
    where m.user_id=brisk_private.current_user_id() and m.state='active' and m.access_level='client_owner'
      and (c.studio_id,c.work_id)=(p_studio,p_client)) then
    raise exception 'Permission required' using errcode='42501';
  end if;
  if p_client is null and p_remove is null then raise exception 'Select a company or projects' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_studio::text,1));
  if cardinality(p_add)>0 then
    if p_client is not null and exists(select from unnest(p_add) added(native_id) where not exists(select
      from brisk_private.studio_work_records r where r.studio_id=p_studio and r.kind='project'
        and r.id=added.native_id and r.data->>'clientId'=p_client)) then
      raise exception 'Project unavailable' using errcode='42501';
    end if;
    perform brisk_test_api.invite_work_projects(p_studio,p_add,p_email,p_role);
  end if;
  for item in select b.project_id from brisk_private.work_project_bindings b
    where b.studio_id=p_studio and (p_client is null or b.client_work_id=p_client)
      and (p_remove is null or b.work_id=any(p_remove)) order by b.project_id loop
    select revision into rev from brisk.projects where id=item.project_id for update;
    select id into pending from brisk.project_invitations where project_id=item.project_id
      and invited_email=lower(btrim(p_email)) and state='pending';
    if pending is not null then
      perform brisk_api.cancel_project_invitation(pending,rev,gen_random_uuid()::text);
      select revision into rev from brisk.projects where id=item.project_id;
    end if;
    select m.user_id into member_id from brisk.project_memberships m join auth.users u on u.id=m.user_id
      where m.project_id=item.project_id and m.revoked_at is null and lower(u.email)=lower(btrim(p_email));
    if member_id is not null then
      perform brisk_api.revoke_project_access(item.project_id,member_id,rev,gen_random_uuid()::text);
    end if;
  end loop;
end $$;
revoke all on function brisk_test_api.change_work_project_access(uuid,text,text[],text,text[],brisk.access_level) from public,anon,authenticated,service_role;
grant execute on function brisk_test_api.change_work_project_access(uuid,text,text[],text,text[],brisk.access_level) to authenticated;
