-- Sellers can change the photos of their ad.

-- A photo change is an ad change: touching the listing lets listings_guard send
-- an unverified seller's live ad back to review (admins and verified dealers
-- are unaffected). Without this, photos could be swapped after approval.
create or replace function public.listing_photos_touch()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.listings set updated_at = now()
  where id = coalesce(new.listing_id, old.listing_id) and status = 'live';
  return null;
end;
$$;

create trigger listing_photos_touch
  after insert or update or delete on public.listing_photos
  for each row execute function public.listing_photos_touch();

-- Replace all photos of an ad in one transaction. Runs as the caller, so RLS
-- still applies; positions follow the array order (first = main photo).
create or replace function public.set_listing_photos(p_listing uuid, p_photos jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  prefix text := auth.uid()::text || '/' || p_listing::text || '/';
begin
  if not exists (select 1 from public.listings
                 where id = p_listing and owner_id = auth.uid() and status in ('pending', 'live')) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) not between 1 and 12 then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_photos) as e
             where left(coalesce(e ->> 'path', ''), length(prefix)) <> prefix
                or left(coalesce(e ->> 'thumb_path', ''), length(prefix)) <> prefix) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;

  delete from public.listing_photos where listing_id = p_listing;
  insert into public.listing_photos (listing_id, position, path, thumb_path, width, height)
  select p_listing, (t.ord - 1)::smallint, t.e ->> 'path', t.e ->> 'thumb_path',
         (t.e ->> 'width')::int, (t.e ->> 'height')::int
  from jsonb_array_elements(p_photos) with ordinality as t(e, ord);
end;
$$;

revoke execute on function public.set_listing_photos(uuid, jsonb) from public, anon;
grant execute on function public.set_listing_photos(uuid, jsonb) to authenticated;
