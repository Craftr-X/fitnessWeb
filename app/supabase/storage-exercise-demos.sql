-- 在 Supabase SQL Editor 幂等执行（建公开读 bucket exercise-demos，限制单文件 ≤5MB 且仅限 video/mp4）

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exercise-demos', 'exercise-demos', true, 5242880, array['video/mp4'])
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['video/mp4'];

drop policy if exists "exercise demos public read" on storage.objects;
create policy "exercise demos public read"
on storage.objects for select
to public
using (bucket_id = 'exercise-demos');
