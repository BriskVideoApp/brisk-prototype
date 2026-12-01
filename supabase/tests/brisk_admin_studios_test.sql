begin;

insert into auth.users(id, email, raw_user_meta_data) values
  ('ad000000-0000-0000-0000-000000000001', 'studio-owner@admin.example.test', '{"display_name":"Synthetic Studio Owner"}'),
  ('ad000000-0000-0000-0000-000000000002', 'studio-support@admin.example.test', '{"display_name":"Synthetic Support"}'),
  ('ad000000-0000-0000-0000-000000000003', 'studio-finance@admin.example.test', '{}'),
  ('ad000000-0000-0000-0000-000000000004', 'studio-platform@admin.example.test', '{}');

insert into brisk.studios(id, name) values
  ('ad100000-0000-0000-0000-000000000001', 'Synthetic Banksia Studio'),
  ('ad100000-0000-0000-0000-000000000002', 'Synthetic Wattle Studio');
insert into brisk.studio_memberships(studio_id, user_id, access_level) values
  ('ad100000-0000-0000-0000-000000000001', 'ad000000-0000-0000-0000-000000000001', 'studio_admin');
insert into brisk.audit_events(studio_id, actor_id, action, entity_type, entity_id) values
  ('ad100000-0000-0000-0000-000000000001', 'ad000000-0000-0000-0000-000000000001', 'studio.created', 'studio',
   'ad100000-0000-0000-0000-000000000001');

insert into brisk_admin.staff_grants values
  ('ad000000-0000-0000-0000-000000000002', 'support'),
  ('ad000000-0000-0000-0000-000000000003', 'finance'),
  ('ad000000-0000-0000-0000-000000000004', 'platform');
insert into brisk_admin.billing_links(studio_id, mode, customer_id) values
  ('ad100000-0000-0000-0000-000000000001', 'test', 'cus_TestBanksia'),
  ('ad100000-0000-0000-0000-000000000001', 'live', 'cus_LiveBanksia');
insert into brisk_admin.contacts(studio_id, id, name, email) values
  ('ad100000-0000-0000-0000-000000000001', 'ad200000-0000-0000-0000-000000000001', 'Sam Banksia', 'sam@admin.example.test'),
  ('ad100000-0000-0000-0000-000000000002', 'ad200000-0000-0000-0000-000000000002', 'Alex Wattle', 'alex@admin.example.test');

do $$
declare
  owner_id constant uuid := 'ad000000-0000-0000-0000-000000000001';
  support constant uuid := 'ad000000-0000-0000-0000-000000000002';
  finance constant uuid := 'ad000000-0000-0000-0000-000000000003';
  platform constant uuid := 'ad000000-0000-0000-0000-000000000004';
  banksia constant uuid := 'ad100000-0000-0000-0000-000000000001';
  wattle constant uuid := 'ad100000-0000-0000-0000-000000000002';
  mail_id constant uuid := 'ad300000-0000-0000-0000-000000000001';
  directory jsonb;
  account jsonb;
  payload jsonb := '{"mode":"test","revision":0,"onboarding_status":"in_progress","next_follow_up":"2026-12-08",
    "account_lead":"ad000000-0000-0000-0000-000000000003","primary_contact":"ad200000-0000-0000-0000-000000000001","billing_contact":null}';
  mail jsonb := '{"mode":"test","key":"ad300000-0000-0000-0000-000000000001","contact_id":"ad200000-0000-0000-0000-000000000001",
    "sender":"ops@admin.example.test","recipient":"sam@admin.example.test","recipient_name":"Sam Banksia",
    "subject":"Synthetic email","message":"A synthetic message.","mail_available":true}';
  stripe jsonb := '{"mode":"test","customer_id":"cus_TestBanksia","observed_at":"2026-11-30T00:00:00Z","additional_page":false,
    "plan":"Synthetic Plus","subscription_status":"active","invoice_status":"paid",
    "invoices":[{"id":"in_TestOne","label":"B-001","status":"paid","event_at":"2026-11-29T00:00:00Z"}]}';
begin
  if has_function_privilege('authenticated', 'brisk_test_api.brisk_admin_studios(uuid,text,uuid,jsonb)', 'EXECUTE')
    or has_function_privilege('anon', 'brisk_test_api.brisk_admin_email_result(uuid,uuid,uuid,text,text)', 'EXECUTE')
    or has_schema_privilege('authenticated', 'brisk_admin', 'USAGE')
    or has_schema_privilege('service_role', 'brisk_admin', 'USAGE') then
    raise exception 'Only the server may call admin RPCs, and the private schema must remain inaccessible';
  end if;

  set local role service_role;
  if brisk_test_api.brisk_admin_studios(owner_id, 'list', null, '{"mode":"test"}')->>'error' <> 'forbidden'
    or brisk_test_api.brisk_admin_studios(owner_id, 'account', wattle, '{"mode":"test"}')->>'error' <> 'forbidden'
    or brisk_test_api.brisk_admin_studios(owner_id, 'account', banksia, '{"mode":"test"}')->>'error' <> 'forbidden' then
    raise exception 'Studio ownership must confer no staff access';
  end if;

  directory := brisk_test_api.brisk_admin_studios(support, 'list', null, '{"mode":"test"}');
  if (select count(*) from jsonb_array_elements(directory->'studios') s where (s->>'id')::uuid in (banksia,wattle)) <> 2
    or not directory->'studios' @> jsonb_build_array(jsonb_build_object('id', banksia,'owner','Synthetic Studio Owner'))
    or not directory->'studios' @> jsonb_build_array(jsonb_build_object('id', wattle,'billing_status','not_connected')) then
    raise exception 'Directory does not contain the two actual studio records';
  end if;

  if brisk_test_api.brisk_admin_studios(support, 'save_account', banksia,
      payload || '{"primary_contact":"ad200000-0000-0000-0000-000000000002"}')->>'error' <> 'invalid_fields'
    or brisk_test_api.brisk_admin_studios(support, 'save_contact', banksia,
      '{"id":"ad200000-0000-0000-0000-000000000002","name":"Edit","email":"edit@admin.example.test"}')->>'error' <> 'contact_not_found' then
    raise exception 'Cross-studio contact changes must be refused';
  end if;
  perform brisk_test_api.brisk_admin_studios(support, 'save_account', banksia, payload);
  if brisk_test_api.brisk_admin_studios(support, 'save_account', banksia, payload)->>'error' <> 'stale_account' then
    raise exception 'A stale account write must be refused';
  end if;
  perform brisk_test_api.brisk_admin_studios(support, 'note', banksia, '{"details":"Internal synthetic note"}');
  perform brisk_test_api.brisk_admin_studios(support, 'outreach', banksia,
    '{"contact_id":"ad200000-0000-0000-0000-000000000001","details":"Synthetic shared-inbox contact"}');

  if brisk_test_api.brisk_admin_studios(support, 'finance_link', banksia, '{"mode":"test"}')->>'error' <> 'forbidden'
    or brisk_test_api.brisk_admin_studios(support, 'grants', null, '{}')->>'error' <> 'forbidden'
    or brisk_test_api.brisk_admin_studios(finance, 'save_account', banksia, payload)->>'error' <> 'forbidden'
    or brisk_test_api.brisk_admin_studios(finance, 'finance_link', banksia, '{"mode":"test"}')->>'customer_id' <> 'cus_TestBanksia'
    or brisk_test_api.brisk_admin_studios(finance, 'finance_link', banksia, '{"mode":"live"}')->>'customer_id' <> 'cus_LiveBanksia' then
    raise exception 'Support, Finance and Platform permissions must stay distinct';
  end if;
  perform brisk_test_api.brisk_admin_studios(finance, 'billing_result', banksia, stripe);
  perform brisk_test_api.brisk_admin_studios(finance, 'billing_result', banksia, stripe);
  directory := brisk_test_api.brisk_admin_studios(support, 'list', null, '{"mode":"test"}');
  if not directory->'studios' @> jsonb_build_array(jsonb_build_object('id', banksia, 'plan','Synthetic Plus', 'billing_status','active', 'payment_status','paid')) then
    raise exception 'The directory must show Stripe-derived values after a refresh';
  end if;

  if brisk_test_api.brisk_admin_studios(support, 'prepare_email', banksia, mail || '{"recipient":"wrong@admin.example.test"}')->>'error' <> 'recipient_changed'
    or brisk_test_api.brisk_admin_studios(support, 'prepare_email', wattle, mail)->>'error' <> 'contact_not_found'
    or brisk_test_api.brisk_admin_studios(support, 'prepare_email', banksia, mail || '{"mail_available":false}')->>'error' <> 'mail_unavailable'
    or brisk_test_api.brisk_admin_studios(support, 'prepare_email', banksia, mail)->>'sent' <> 'false' then
    raise exception 'The exact preview and named studio recipient must be checked';
  end if;
  perform brisk_test_api.brisk_admin_email_result(support, banksia, mail_id, null, 'unconfirmed');
  perform brisk_test_api.brisk_admin_email_result(support, banksia, mail_id, 'synthetic-receipt', 'accepted');
  perform brisk_test_api.brisk_admin_email_result(support, banksia, mail_id, 'synthetic-receipt', 'accepted');
  if brisk_test_api.brisk_admin_studios(support, 'prepare_email', banksia, mail)->>'sent' <> 'true'
    or brisk_test_api.brisk_admin_studios(support, 'prepare_email', banksia, mail || '{"message":"Other text"}')->>'error' <> 'email_key_conflict' then
    raise exception 'Repeated confirmation must reuse the successful delivery';
  end if;

  account := brisk_test_api.brisk_admin_studios(support, 'account', banksia, '{"mode":"test"}');
  if (select count(*) from jsonb_array_elements(account->'activity') event where event->>'kind' = 'email') <> 1
    or (select count(*) from jsonb_array_elements(account->'activity') event where event->>'kind' = 'billing') <> 2
    or not account->'activity' @> '[{"kind":"note","details":"Internal synthetic note"},{"kind":"outreach","details":"Synthetic shared-inbox contact"}]'
    or account->>'revision' <> '1' or account->'studio'->>'lead' <> 'studio-finance'
    or account->'studio'->>'last_contact' is null
    or brisk_test_api.brisk_admin_studios(support, 'account', banksia, '{"mode":"live"}')->'activity' @> '[{"kind":"billing"}]'
    or brisk_test_api.brisk_admin_studios(support, 'account', wattle, '{"mode":"test"}')->'activity' <> '[]'::jsonb then
    raise exception 'Timeline must preserve studio and billing mode boundaries';
  end if;

  perform brisk_test_api.brisk_admin_studios(platform, 'set_grant', null,
    '{"email":"studio-support@admin.example.test","role":"support","enabled":false}');
  if brisk_test_api.brisk_admin_studios(support, 'list', null, '{}')->>'error' <> 'forbidden'
    or brisk_test_api.brisk_admin_studios(support, 'account', banksia, '{}')->>'error' <> 'forbidden' then
    raise exception 'Revocation must be effective on the next request';
  end if;
  reset role;
  if not exists(select from brisk_admin.security_audit where actor_id = owner_id and outcome = 'forbidden')
    or not exists(select from brisk_admin.security_audit where actor_id = support and studio_id = banksia and action = 'send_email' and outcome = 'accepted')
    or (select count(*) from brisk_admin.email_attempts where studio_id = banksia) <> 1
    or (select count(*) from brisk.studio_memberships where studio_id = banksia) <> 1 then
    raise exception 'The audit, delivery record and workspace membership are separate';
  end if;
end
$$;

rollback;
