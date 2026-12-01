-- The staff console is a server-only boundary. Its data has no tenant grants.
create schema brisk_admin;
revoke all on schema brisk_admin from public, anon, authenticated, service_role;

create table brisk_admin.staff_grants (
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('support', 'finance', 'platform')),
  primary key (user_id, role)
);

create table brisk_admin.contacts (
  studio_id uuid not null references brisk.studios(id),
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 150),
  email text not null check (length(email) <= 254 and email ~ '^[^[:space:]@<>,;]+@[^[:space:]@<>,;]+\.[^[:space:]@<>,;]+$'),
  job_title text check (length(job_title) <= 150),
  phone text check (length(phone) <= 60),
  primary key (studio_id, id)
);

create table brisk_admin.accounts (
  studio_id uuid primary key references brisk.studios(id),
  onboarding_status text check (onboarding_status in ('not_started', 'in_progress', 'complete')),
  account_lead uuid references auth.users(id),
  primary_contact uuid,
  billing_contact uuid,
  next_follow_up date,
  revision integer not null default 0,
  foreign key (studio_id, primary_contact) references brisk_admin.contacts(studio_id, id),
  foreign key (studio_id, billing_contact) references brisk_admin.contacts(studio_id, id)
);

create table brisk_admin.billing_links (
  studio_id uuid not null references brisk.studios(id),
  mode text not null check (mode in ('test', 'live')),
  customer_id text not null check (customer_id ~ '^cus_[A-Za-z0-9]+$'),
  plan text,
  subscription_status text,
  invoice_status text,
  refreshed_at timestamptz,
  primary key (studio_id, mode),
  unique (mode, customer_id)
);

create table brisk_admin.activity (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references brisk.studios(id),
  actor_id uuid not null,
  kind text not null check (kind in ('account', 'contact', 'note', 'outreach', 'email', 'billing')),
  summary text not null,
  details text,
  occurred_at timestamptz not null default clock_timestamp(),
  billing_mode text check (billing_mode in ('test', 'live')),
  provider_event text,
  check ((kind = 'billing') = (billing_mode is not null)),
  unique (studio_id, billing_mode, provider_event)
);
create index on brisk_admin.activity (studio_id, occurred_at desc);
create index on brisk_admin.activity (studio_id, occurred_at desc) where kind in ('outreach', 'email');

create table brisk_admin.email_attempts (
  id uuid primary key,
  studio_id uuid not null references brisk.studios(id),
  actor_id uuid not null,
  contact_id uuid not null,
  sender text not null,
  recipient text not null,
  recipient_name text not null,
  subject text not null,
  message text not null,
  provider_receipt text,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (studio_id, contact_id) references brisk_admin.contacts(studio_id, id)
);

create table brisk_admin.security_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  studio_id uuid,
  action text not null,
  occurred_at timestamptz not null default clock_timestamp(),
  outcome text not null
);

alter table brisk_admin.staff_grants enable row level security;
alter table brisk_admin.contacts enable row level security;
alter table brisk_admin.accounts enable row level security;
alter table brisk_admin.billing_links enable row level security;
alter table brisk_admin.activity enable row level security;
alter table brisk_admin.email_attempts enable row level security;
alter table brisk_admin.security_audit enable row level security;

create index on brisk.audit_events (studio_id, action, occurred_at)
  where action in ('studio.created', 'studio.onboarding.completed');

create function brisk_admin.studio_summary(p_mode text)
returns table (id uuid, name text, signup_at timestamptz, owner text, owner_email text,
  onboarding_status text, lead text, plan text, billing_status text, payment_status text, last_contact timestamptz)
language sql stable set search_path = '' as $$
  select s.id, s.name, s.created_at, owner.display_name, owner.email,
    coalesce(a.onboarding_status, case when exists (
      select from brisk.audit_events e where e.studio_id = s.id and e.action = 'studio.onboarding.completed'
    ) then 'complete' end),
    case when exists (select from brisk_admin.staff_grants g where g.user_id = a.account_lead and g.role in ('support', 'finance'))
      then coalesce(lead.display_name, lead_user.email) end,
    b.plan, case when b.customer_id is null then 'not_connected'
      when b.refreshed_at is null then 'unknown' else coalesce(b.subscription_status, 'unknown') end, b.invoice_status,
    (select max(event.occurred_at) from brisk_admin.activity event
      where event.studio_id = s.id and event.kind in ('outreach', 'email'))
  from brisk.studios s
  left join brisk_admin.accounts a on a.studio_id = s.id
  left join auth.users lead_user on lead_user.id = a.account_lead
  left join brisk.profiles lead on lead.user_id = a.account_lead
  left join brisk_admin.billing_links b on b.studio_id = s.id and b.mode = p_mode
  left join lateral (
    select p.display_name, p.email
    from brisk.audit_events e
    join brisk.studio_memberships m on m.studio_id = s.id and m.user_id = e.actor_id
      and m.access_level = 'studio_admin' and m.state = 'active'
    join brisk.profiles p on p.user_id = m.user_id
    where e.studio_id = s.id and e.action = 'studio.created'
    order by e.occurred_at, e.id limit 1
  ) owner on true
$$;

create function brisk_admin.perform(p_actor uuid, p_action text, p_studio uuid, v jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  grants text[];
  billing_environment text := v->>'mode';
  account brisk_admin.accounts%rowtype;
  contact brisk_admin.contacts%rowtype;
  attempt brisk_admin.email_attempts%rowtype;
  billing brisk_admin.billing_links%rowtype;
  studio jsonb;
  result jsonb;
  entry jsonb;
  invoice jsonb;
  target uuid;
  lead uuid;
begin
  if p_action = 'set_grant' then
    perform pg_advisory_xact_lock(hashtext('brisk_admin.staff_grants'));
  end if;
  -- Lock current grants so revocation and a permitted operation have a defined order.
  select array(select g.role from brisk_admin.staff_grants g
    where g.user_id = p_actor order by g.role for share) into grants;
  if p_action not in ('list', 'account', 'save_account', 'save_contact', 'note', 'outreach',
      'billing', 'finance_link', 'billing_result', 'billing_failed', 'prepare_email', 'grants', 'set_grant')
    or cardinality(grants) = 0
    or (p_action in ('save_account', 'save_contact', 'note', 'outreach', 'prepare_email') and not 'support' = any(grants))
    or (p_action = 'finance_link' and not 'finance' = any(grants))
    or (p_action in ('grants', 'set_grant') and not 'platform' = any(grants)) then
    return jsonb_build_object('error', 'forbidden');
  end if;

  if p_action = 'grants' then
    return jsonb_build_object('staff', coalesce((
      select jsonb_agg(staff order by staff.email) from (
        select u.email, array_agg(g.role order by g.role) as roles
        from brisk_admin.staff_grants g join auth.users u on u.id = g.user_id
        group by u.id, u.email
      ) staff), '[]'::jsonb));
  elsif p_action = 'set_grant' then
    select id into target from auth.users where lower(email) = lower(v->>'email') and email_confirmed_at is not null;
    if target is null then return jsonb_build_object('error', 'staff_not_found'); end if;
    -- A platform operator cannot remove their own recovery access.
    if target = p_actor and v->>'role' = 'platform' and not (v->>'enabled')::boolean then
      return jsonb_build_object('error', 'self_revoke');
    end if;
    if (v->>'enabled')::boolean then
      insert into brisk_admin.staff_grants values (target, v->>'role') on conflict do nothing;
    else
      delete from brisk_admin.staff_grants where user_id = target and role = v->>'role';
    end if;
    return jsonb_build_object('updated', true);
  elsif p_action = 'list' then
    select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('search_contacts', coalesce((
      select jsonb_agg(c.name || ' ' || c.email order by c.name)
      from brisk_admin.contacts c where c.studio_id = s.id), '[]'::jsonb)) order by s.name, s.id), '[]'::jsonb)
      into result from brisk_admin.studio_summary(billing_environment) s;
    return jsonb_build_object('roles', grants, 'studios', result);
  end if;

  select to_jsonb(s) into studio from brisk_admin.studio_summary(billing_environment) s where s.id = p_studio;
  if studio is null then return jsonb_build_object('error', 'not_found'); end if;

  if p_action = 'account' then
    select * into account from brisk_admin.accounts where studio_id = p_studio;
    return jsonb_build_object('roles', grants, 'studio', studio,
      'revision', coalesce(account.revision, 0), 'account_lead', account.account_lead,
      'primary_contact', account.primary_contact, 'billing_contact', account.billing_contact,
      'next_follow_up', account.next_follow_up,
      'contacts', coalesce((select jsonb_agg(to_jsonb(c) - 'studio_id' order by c.name, c.id)
        from brisk_admin.contacts c where c.studio_id = p_studio), '[]'::jsonb),
      'leads', case when 'support' = any(grants) then coalesce((
        select jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(p.display_name, u.email), 'email', u.email)
          order by coalesce(p.display_name, u.email), u.id)
        from auth.users u left join brisk.profiles p on p.user_id = u.id
        where exists (select from brisk_admin.staff_grants g where g.user_id = u.id and g.role in ('support', 'finance'))), '[]'::jsonb)
        else '[]'::jsonb end,
      'activity', coalesce((select jsonb_agg(to_jsonb(e) order by e.occurred_at desc, e.id)
        from (select id, kind, summary, details, occurred_at
          from brisk_admin.activity where studio_id = p_studio and (billing_mode is null or billing_mode = billing_environment)
          order by occurred_at desc, id) e), '[]'::jsonb));
  elsif p_action = 'save_account' then
    lead := (v->>'account_lead')::uuid;
    if lead is not null and not exists (select from brisk_admin.staff_grants g
      where g.user_id = lead and g.role in ('support', 'finance')) then
      return jsonb_build_object('error', 'invalid_lead');
    end if;
    insert into brisk_admin.accounts(studio_id) values (p_studio) on conflict do nothing;
    update brisk_admin.accounts set onboarding_status = v->>'onboarding_status', account_lead = lead,
      primary_contact = (v->>'primary_contact')::uuid, billing_contact = (v->>'billing_contact')::uuid,
      next_follow_up = (v->>'next_follow_up')::date, revision = revision + 1
      where studio_id = p_studio and revision = (v->>'revision')::integer;
    if not found then return jsonb_build_object('error', 'stale_account'); end if;
    insert into brisk_admin.activity(studio_id, actor_id, kind, summary)
      values (p_studio, p_actor, 'account', 'Account details updated');
  elsif p_action = 'save_contact' then
    if v->>'id' is null then
      insert into brisk_admin.contacts(studio_id, name, email, job_title, phone)
        values (p_studio, v->>'name', lower(v->>'email'), v->>'job_title', v->>'phone') returning * into contact;
    else
      update brisk_admin.contacts set name = v->>'name', email = lower(v->>'email'),
        job_title = v->>'job_title', phone = v->>'phone'
        where studio_id = p_studio and id = (v->>'id')::uuid returning * into contact;
      if not found then return jsonb_build_object('error', 'contact_not_found'); end if;
    end if;
    insert into brisk_admin.activity(studio_id, actor_id, kind, summary)
      values (p_studio, p_actor, 'contact', case when v->>'id' is null then 'Contact added: ' else 'Contact updated: ' end || contact.name);
  elsif p_action in ('note', 'outreach') then
    if p_action = 'outreach' then
      select * into contact from brisk_admin.contacts where studio_id = p_studio and id = (v->>'contact_id')::uuid;
      if not found then return jsonb_build_object('error', 'contact_not_found'); end if;
    end if;
    insert into brisk_admin.activity(studio_id, actor_id, kind, summary, details)
      values (p_studio, p_actor, p_action,
        case when p_action = 'note' then 'Internal note' else 'Outreach recorded: ' || contact.name end, v->>'details');
  elsif p_action in ('billing', 'finance_link') then
    select * into billing from brisk_admin.billing_links where studio_id = p_studio and billing_links.mode = billing_environment;
    if p_action = 'finance_link' and billing.customer_id is null then
      return jsonb_build_object('error', 'not_connected');
    end if;
    return jsonb_build_object('customer_id', billing.customer_id, 'finance', 'finance' = any(grants));
  elsif p_action = 'billing_failed' then
    return jsonb_build_object('audit_outcome', 'provider_unavailable');
  elsif p_action = 'billing_result' then
    select * into billing from brisk_admin.billing_links where studio_id = p_studio and billing_links.mode = billing_environment for update;
    if not found or billing.customer_id is distinct from v->>'customer_id' then
      return jsonb_build_object('error', 'billing_changed');
    end if;
    if not (v->>'additional_page')::boolean
      and (billing.refreshed_at is null or billing.refreshed_at < (v->>'observed_at')::timestamptz) then
      if billing.refreshed_at is null or (billing.plan, billing.subscription_status) is distinct from
        (v->>'plan', v->>'subscription_status') then
        insert into brisk_admin.activity(studio_id, actor_id, kind, summary, billing_mode)
          values (p_studio, p_actor, 'billing', 'Stripe subscription: ' || (v->>'subscription_status'), billing_environment);
      end if;
      update brisk_admin.billing_links set plan = v->>'plan', subscription_status = v->>'subscription_status',
        invoice_status = v->>'invoice_status', refreshed_at = (v->>'observed_at')::timestamptz
        where studio_id = p_studio and billing_links.mode = billing_environment;
    end if;
    for invoice in select value from jsonb_array_elements(v->'invoices') loop
      insert into brisk_admin.activity(studio_id, actor_id, kind, summary, billing_mode, provider_event, occurred_at)
        values (p_studio, p_actor, 'billing', 'Stripe invoice ' || (invoice->>'label') || ': ' || (invoice->>'status'),
          billing_environment, (invoice->>'id') || '/' || (invoice->>'status'), (invoice->>'event_at')::timestamptz)
        on conflict (studio_id, billing_mode, provider_event) do nothing;
    end loop;
  elsif p_action = 'prepare_email' then
    select * into contact from brisk_admin.contacts where studio_id = p_studio and id = (v->>'contact_id')::uuid for share;
    if not found then return jsonb_build_object('error', 'contact_not_found'); end if;
    if (contact.name, contact.email) is distinct from (v->>'recipient_name', v->>'recipient') then
      return jsonb_build_object('error', 'recipient_changed');
    end if;
    if not coalesce((v->>'mail_available')::boolean, false) then
      return jsonb_build_object('error', 'mail_unavailable');
    end if;
    insert into brisk_admin.email_attempts(id, studio_id, actor_id, contact_id, sender, recipient, recipient_name, subject, message)
      values ((v->>'key')::uuid, p_studio, p_actor, contact.id, v->>'sender', contact.email, contact.name, v->>'subject', v->>'message')
      on conflict (id) do nothing;
    select * into attempt from brisk_admin.email_attempts where id = (v->>'key')::uuid;
    if (attempt.studio_id, attempt.actor_id, attempt.contact_id, attempt.sender, attempt.recipient, attempt.recipient_name,
        attempt.subject, attempt.message) is distinct from
      (p_studio, p_actor, contact.id, v->>'sender', contact.email, contact.name, v->>'subject', v->>'message') then
      return jsonb_build_object('error', 'email_key_conflict');
    end if;
    if attempt.provider_receipt is null and attempt.created_at < clock_timestamp() - interval '20 hours' then
      return jsonb_build_object('error', 'email_retry_expired');
    end if;
    return jsonb_build_object('sent', attempt.provider_receipt is not null);
  end if;
  return jsonb_build_object('updated', true);
exception
  when foreign_key_violation or check_violation or invalid_text_representation or datetime_field_overflow then
    return jsonb_build_object('error', 'invalid_fields');
end
$$;

-- Public HTTP routes verify Auth, then call these RPCs with a server-only key.
-- This function lives in the existing exposed schema but is never callable by browser roles.
create function brisk_test_api.brisk_admin_studios(p_actor uuid, p_action text, p_studio uuid, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_actor is null then return jsonb_build_object('error', 'forbidden'); end if;
  result := brisk_admin.perform(p_actor, p_action, p_studio, p_input);
  insert into brisk_admin.security_audit(actor_id, studio_id, action, outcome)
    values (p_actor, p_studio, p_action, coalesce(result->>'error', result->>'audit_outcome', 'success'));
  return result - 'audit_outcome';
end
$$;

create function brisk_test_api.brisk_admin_email_result(
  p_actor uuid, p_studio uuid, p_key uuid, p_receipt text, p_outcome text
) returns void language plpgsql security definer set search_path = '' as $$
declare attempt brisk_admin.email_attempts%rowtype;
begin
  select * into attempt from brisk_admin.email_attempts
    where id = p_key and studio_id = p_studio and actor_id = p_actor for update;
  if not found then raise exception 'Email attempt unavailable'; end if;
  if p_receipt is not null and attempt.provider_receipt is null then
    update brisk_admin.email_attempts set provider_receipt = p_receipt where id = p_key;
    insert into brisk_admin.activity(studio_id, actor_id, kind, summary, details)
      values (p_studio, p_actor, 'email', 'Email sent to ' || attempt.recipient_name,
        attempt.sender || ' → ' || attempt.recipient || E'\n' || attempt.subject || E'\n\n' || attempt.message);
  end if;
  insert into brisk_admin.security_audit(actor_id, studio_id, action, outcome)
    values (p_actor, p_studio, 'send_email', p_outcome);
end
$$;

revoke all on all functions in schema brisk_admin from public, anon, authenticated, service_role;
revoke all on function brisk_test_api.brisk_admin_studios(uuid, text, uuid, jsonb),
  brisk_test_api.brisk_admin_email_result(uuid, uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant usage on schema brisk_test_api to service_role;
grant execute on function brisk_test_api.brisk_admin_studios(uuid, text, uuid, jsonb),
  brisk_test_api.brisk_admin_email_result(uuid, uuid, uuid, text, text) to service_role;
