-- Resolve delivery from a recent invitation written by the verified caller.
-- The browser cannot supply an arbitrary address, subject or deep link.
create function brisk_private.read_invitation_delivery(p_studio uuid,p_email text)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object('id',i.id,'email',i.email)
  from (
    select t.id,t.email,t.expires_at-interval '7 days' as created
    from brisk_private.pending_teammates t
    where t.studio_id=p_studio and t.email=lower(btrim(p_email))
      and t.inviter=brisk_private.current_user_id()
    union all
    select p.id,p.invited_email,p.created_at
    from brisk.project_invitations p
    join brisk_private.work_invitation_claims k on k.invitation_id=p.id
    join brisk_private.invitable_work_projects b on b.project_id=p.project_id
    where p.studio_id=p_studio and p.invited_email=lower(btrim(p_email))
      and p.invited_by=brisk_private.current_user_id() and p.state='pending' and p.expires_at>now()
      and (brisk_private.is_studio_staff(p_studio)
        or (p.access_level='client_user' and brisk_private.is_client_owner(p.client_company_id)
          and brisk_private.has_project_access(p.project_id)))
  ) i
  where i.created>=now()-interval '20 minutes'
  order by i.created,i.id limit 1
$$;

create function brisk_test_api.read_invitation_delivery(p_studio uuid,p_email text)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  select brisk_private.read_invitation_delivery(p_studio,p_email)
$$;
revoke all on function brisk_private.read_invitation_delivery(uuid,text),brisk_test_api.read_invitation_delivery(uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function brisk_private.read_invitation_delivery(uuid,text),brisk_test_api.read_invitation_delivery(uuid,text)
  to authenticated;
