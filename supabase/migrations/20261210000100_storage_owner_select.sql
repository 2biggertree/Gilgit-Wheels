-- Storage's remove() and upsert paths read the object row first, so owners
-- (and admins) need a SELECT policy on their own files. Public reads of the
-- bucket do not go through this policy.
create policy photos_owner_select on storage.objects for select to authenticated using (
  bucket_id = 'listing-photos'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
