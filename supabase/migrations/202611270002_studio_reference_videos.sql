insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-reference-videos', 'studio-reference-videos', false, 52428800,
        array['video/mp4','video/webm','video/quicktime']);

create function brisk_private.can_access_reference_video(object_name text, require_unused boolean default false)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select case when object_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|webm|mov)$'
    then brisk_private.is_studio_staff(split_part(object_name,'/',1)::uuid)
      and (not require_unused or not exists (
        select from brisk_private.studio_references r
        where r.studio_id=split_part(object_name,'/',1)::uuid and
          r.url='https://ujfxeoyfpobxvvhdxqnu.supabase.co/storage/v1/object/authenticated/studio-reference-videos/' || object_name
      ))
    else false end
$$;
revoke all on function brisk_private.can_access_reference_video(text,boolean) from public;
grant execute on function brisk_private.can_access_reference_video(text,boolean) to authenticated;

create policy studio_reference_video_read on storage.objects for select to authenticated
using (bucket_id='studio-reference-videos' and brisk_private.can_access_reference_video(name));
create policy studio_reference_video_upload on storage.objects for insert to authenticated
with check (bucket_id='studio-reference-videos' and brisk_private.can_access_reference_video(name));
create policy studio_reference_video_remove on storage.objects for delete to authenticated
using (bucket_id='studio-reference-videos' and brisk_private.can_access_reference_video(name,true));
