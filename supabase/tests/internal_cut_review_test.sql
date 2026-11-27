\set ON_ERROR_STOP on
begin;
insert into brisk.studios(id,name) values ('62f440e0-dc70-43c0-8692-8cb381e0540b','Studio QC') on conflict do nothing;
insert into brisk.client_companies(id,studio_id,name)
values ('52abad1d-26e5-443b-93b1-7cde780ed41e','62f440e0-dc70-43c0-8692-8cb381e0540b','Synthetic QC') on conflict do nothing;
insert into brisk.studio_memberships(studio_id,user_id,access_level) values
('62f440e0-dc70-43c0-8692-8cb381e0540b','00000000-0000-0000-0000-000000000001','studio_admin'),
('62f440e0-dc70-43c0-8692-8cb381e0540b','00000000-0000-0000-0000-000000000002','studio_staff'),
('62f440e0-dc70-43c0-8692-8cb381e0540b','00000000-0000-0000-0000-000000000003','studio_freelancer') on conflict do nothing;
insert into brisk.projects(id,studio_id,client_company_id,name,project_code,created_by) values
('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','62f440e0-dc70-43c0-8692-8cb381e0540b','52abad1d-26e5-443b-93b1-7cde780ed41e','Studio cut','qc-test','00000000-0000-0000-0000-000000000001');
insert into brisk.media_assets(id,studio_id,project_id,name) values
('9dced882-63c7-48c3-b10b-cab94dc2a470','62f440e0-dc70-43c0-8692-8cb381e0540b','d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','Synthetic QC clip');
insert into brisk.media_versions(id,media_asset_id,project_id,version_number,storage_reference,created_by) values
('9dced882-63c7-48c3-b10b-cab94dc2a471','9dced882-63c7-48c3-b10b-cab94dc2a470','d31eaa64-c2e8-4002-bd9c-8d16ee1bb415',1,'synthetic:mux-review-cut-v1:fixturePlayback:highest.mp4','00000000-0000-0000-0000-000000000001'),
('9dced882-63c7-48c3-b10b-cab94dc2a472','9dced882-63c7-48c3-b10b-cab94dc2a470','d31eaa64-c2e8-4002-bd9c-8d16ee1bb415',2,'synthetic:different-cut','00000000-0000-0000-0000-000000000001');

select test.assert_true(not has_table_privilege('authenticated','brisk_private.internal_cut_notes','SELECT,INSERT,UPDATE,DELETE'), 'cut notes are private');
select test.assert_true(not has_function_privilege('anon','brisk_test_api.check_internal_cut_playback(uuid,uuid)','EXECUTE'), 'playback check requires authentication');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select test.assert_true(brisk_test_api.check_internal_cut_playback('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a471')
  @> '{"actor_id":"00000000-0000-0000-0000-000000000001","playback_id":"fixturePlayback","rendition":"highest.mp4"}'::jsonb,'Studio Admin sees the playback belonging to the pinned cut');
select brisk_test_api.add_internal_cut_note('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a471',
  '9dced882-63c7-48c3-b10b-cab94dc2a473',4125,'Hold on this frame.') as receipt \gset
select test.assert_true(brisk_test_api.add_internal_cut_note('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a471',
  '9dced882-63c7-48c3-b10b-cab94dc2a473',4125,'Hold on this frame.')=:'receipt'::jsonb,'same note returns its receipt');
select test.expect_error($q$select brisk_test_api.read_internal_cut_review('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a472')$q$,'42501','a different cut cannot inherit the review');
select test.expect_error($q$select brisk_test_api.add_internal_cut_note('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a471','9dced882-63c7-48c3-b10b-cab94dc2a474',8001,'Off the end')$q$,'22023','timestamp must be on the clip');

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select test.assert_true(brisk_test_api.read_internal_cut_review('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a471')#>>'{notes,0,time_ms}'='4125','Studio Staff reads the saved timecode');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
select test.expect_error($q$select brisk_test_api.check_internal_cut_playback('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a471')$q$,'42501','Freelancer has no Studio QC playback');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select test.expect_error($q$select brisk_test_api.read_internal_cut_review('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a471')$q$,'42501','Client has no Studio QC notes');

reset role;
select test.assert_true((select count(*)=1 and bool_and(details='{}') from brisk.audit_events where project_id='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415' and action='project.cut.note_added'),'retry stores one audit entry');
select test.assert_true((select revision=1 from brisk.projects where id='d31eaa64-c2e8-4002-bd9c-8d16ee1bb415'),'notes leave the project revision intact');
update brisk.studio_memberships set state='revoked',revoked_at=clock_timestamp() where studio_id='62f440e0-dc70-43c0-8692-8cb381e0540b' and user_id='00000000-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
select test.expect_error($q$select brisk_test_api.check_internal_cut_playback('d31eaa64-c2e8-4002-bd9c-8d16ee1bb415','9dced882-63c7-48c3-b10b-cab94dc2a471')$q$,'42501','revoked Staff cannot reopen cut');
rollback;
