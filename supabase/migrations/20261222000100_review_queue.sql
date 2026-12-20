-- The review queue: rejected ads with a reason, approve-with-edits, duplicate and seller-history lookups.

alter table public.listings
  add column rejection_code text check (rejection_code in
    ('photos', 'details', 'price', 'paperwork', 'duplicate', 'not_allowed', 'other')),
  add column rejection_note text check (char_length(rejection_note) <= 300),
  add constraint listings_rejected_has_reason check (status <> 'rejected' or rejection_code is not null);

-- A 64-bit "difference hash" of each photo, made on the phone: the same picture re-uploaded (even resized
-- or recompressed) has almost the same hash, so copied photos can be flagged.
alter table public.listing_photos add column phash text check (phash ~ '^[0-9a-f]{16}$');

create or replace function public.listing_photos_touch()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.listings set updated_at = now()
  where id = coalesce(new.listing_id, old.listing_id) and status in ('live', 'rejected');
  return null;
end;
$$;


create or replace function public.set_listing_photos(p_listing uuid, p_photos jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  prefix text := auth.uid()::text || '/' || p_listing::text || '/';
begin
  if not exists (select 1 from public.listings
                 where id = p_listing and owner_id = auth.uid() and status in ('pending', 'live', 'rejected')) then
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
  insert into public.listing_photos (listing_id, position, path, thumb_path, width, height, phash)
  select p_listing, (t.ord - 1)::smallint, t.e ->> 'path', t.e ->> 'thumb_path',
         (t.e ->> 'width')::int, (t.e ->> 'height')::int, nullif(t.e ->> 'phash', '')
  from jsonb_array_elements(p_photos) with ordinality as t(e, ord);
end;
$$;


create or replace function public.listings_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_status   public.paperwork_statuses%rowtype;
  v_district int;
  v_dealer   public.dealers%rowtype;
begin
  new.chassis_no := public.normalize_chassis(new.chassis_no);

  -- Model must belong to make.
  if not exists (select 1 from public.models where id = new.model_id and make_id = new.make_id) then
    raise exception 'MODEL_MAKE_MISMATCH' using errcode = 'P0001';
  end if;

  -- NCP posting rule: the ad's town must be in a permitted district.
  select * into v_status from public.paperwork_statuses where code = new.paperwork_status;
  select district_id into v_district from public.towns where id = new.town_id;
  if v_status.allowed_district_ids is not null
     and not (v_district = any (v_status.allowed_district_ids)) then
    raise exception 'PAPERWORK_TOWN_NOT_ALLOWED' using errcode = 'P0001';
  end if;

  -- Stolen / flagged chassis numbers are refused outright.
  if new.chassis_no is not null
     and exists (select 1 from public.flagged_chassis where chassis_no = new.chassis_no) then
    raise exception 'CHASSIS_FLAGGED' using errcode = 'P0001';
  end if;

  -- Duplicate active chassis gets a readable error (the unique index is the backstop).
  if new.chassis_no is not null and exists (
       select 1 from public.listings
       where chassis_no = new.chassis_no
         and status in ('pending', 'live', 'hidden')
         and id <> new.id) then
    raise exception 'CHASSIS_DUPLICATE' using errcode = 'P0001';
  end if;

  select * into v_dealer from public.dealers where owner_id = new.owner_id;

  if tg_op = 'INSERT' then
    new.dealer_id   := v_dealer.id;
    new.seller_type := case when v_dealer.id is null then 'private' else 'dealer' end::public.seller_type;
    if not public.is_staff() then
      -- Verified dealers publish straight away; everyone else waits for approval.
      new.status := case when coalesce(v_dealer.verified, false) then 'live' else 'pending' end::public.listing_status;
    end if;
  else
    new.owner_id    := old.owner_id;
    new.dealer_id   := old.dealer_id;
    new.seller_type := old.seller_type;
    new.created_at  := old.created_at;

    if not (public.is_staff() or coalesce(current_setting('gw.renewing', true), '') = '1') then
      if old.status = 'deleted' then
        raise exception 'LISTING_DELETED' using errcode = 'P0001';
      end if;
      if old.status = 'hidden' and new.status is distinct from old.status and new.status <> 'deleted' then
        raise exception 'STATUS_CHANGE_NOT_ALLOWED' using errcode = 'P0001';
      end if;
      if new.status is distinct from old.status and new.status not in ('sold', 'deleted') then
        raise exception 'STATUS_CHANGE_NOT_ALLOWED' using errcode = 'P0001';
      end if;
      -- Fixing a rejected ad resubmits it.
      if old.status = 'rejected' and new.status = old.status then
        new.status := case when coalesce(v_dealer.verified, false) then 'live' else 'pending' end::public.listing_status;
      end if;
      -- Editing a live ad sends it back to review unless the dealer is verified.
      if new.status = old.status and old.status = 'live' and not coalesce(v_dealer.verified, false) then
        new.status := 'pending';
      end if;
    elsif public.is_moderator() and new.status is distinct from old.status then
      insert into public.admin_log (admin_id, action, target_type, target_id, payload)
      values (auth.uid(), 'listing_' || new.status::text, 'listing', new.id::text,
              jsonb_build_object('from', old.status, 'to', new.status, 'code', new.rejection_code, 'note', new.rejection_note));
    end if;
  end if;

  if new.status = 'live' and new.published_at is null then
    new.published_at := now();
  end if;
  -- The 60 days start when the ad first goes live; renew_listing() restarts them.
  -- (an admin putting an expired ad back live also gets a fresh 60 days)
  if new.status = 'live' and (new.expires_at is null
       or (tg_op = 'UPDATE' and old.status <> 'live' and new.expires_at <= now())) then
    new.expires_at := now() + interval '60 days';
  end if;
  -- The price buyers last saw (an edit under review keeps the old one until it is approved).
  if new.status = 'live' then
    new.live_price_pkr := new.price_pkr;
  end if;
  if new.status <> 'rejected' then
    new.rejection_code := null;
    new.rejection_note := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;




create or replace function public.listings_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_title text := public.listing_title(new.id);
begin
  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status = 'live' then
      perform public.notify(new.owner_id, 'ad_approved', jsonb_build_object('listing_id', new.id, 'title', v_title));
    elsif new.status = 'rejected' and old.status in ('pending', 'live', 'hidden') then
      perform public.notify(new.owner_id, 'ad_rejected',
        jsonb_build_object('listing_id', new.id, 'title', v_title, 'code', new.rejection_code, 'note', new.rejection_note));
    elsif new.status = 'hidden' and old.status in ('pending', 'live') then
      perform public.notify(new.owner_id, 'ad_hidden', jsonb_build_object('listing_id', new.id, 'title', v_title));
    elsif new.status = 'sold' and old.status = 'live' then
      insert into public.notifications (user_id, type, data)
      select f.user_id, 'fav_sold', jsonb_build_object('listing_id', new.id, 'title', v_title)
        from public.favourites f where f.listing_id = new.id and f.user_id <> new.owner_id;
    end if;
  end if;
  if new.status = 'live' and new.live_price_pkr < old.live_price_pkr then
    insert into public.notifications (user_id, type, data)
    select f.user_id, 'fav_price', jsonb_build_object('listing_id', new.id, 'title', v_title, 'old', old.live_price_pkr, 'new', new.live_price_pkr)
      from public.favourites f where f.listing_id = new.id and f.user_id <> new.owner_id;
  end if;
  return new;
end;
$$;

-- Moderator: refuse an ad with a reason. The seller is told and can fix and resubmit.
create or replace function public.reject_listing(p_id uuid, p_code text, p_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_moderator() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if p_code not in ('photos', 'details', 'price', 'paperwork', 'duplicate', 'not_allowed', 'other') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  update public.listings
     set status = 'rejected', rejection_code = p_code, rejection_note = nullif(left(btrim(coalesce(p_note, '')), 300), '')
   where id = p_id and status in ('pending', 'live', 'hidden');
  if not found then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
end;
$$;
revoke all on function public.reject_listing(uuid, text, text) from public, anon;
grant execute on function public.reject_listing(uuid, text, text) to authenticated;

-- Moderator: approve, optionally correcting a few fields first. What changed is written to the audit log.
create or replace function public.approve_listing(p_id uuid, p_edits jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.listings%rowtype;
  n public.listings%rowtype;
  v_changes jsonb;
begin
  if not public.is_moderator() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select * into o from public.listings where id = p_id and status = 'pending' for update;
  if not found then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  p_edits := coalesce(p_edits, '{}'::jsonb);

  update public.listings set
    variant     = case when p_edits ? 'variant'     then nullif(left(btrim(p_edits ->> 'variant'), 60), '') else variant end,
    colour      = case when p_edits ? 'colour'      then nullif(left(btrim(p_edits ->> 'colour'), 40), '') else colour end,
    description = case when p_edits ? 'description' then nullif(left(btrim(p_edits ->> 'description'), 4000), '') else description end,
    mileage_km  = case when p_edits ? 'mileage_km'  then nullif(btrim(p_edits ->> 'mileage_km'), '')::int else mileage_km end,
    engine_cc   = case when p_edits ? 'engine_cc'   then nullif(btrim(p_edits ->> 'engine_cc'), '')::int else engine_cc end,
    status      = 'live'
  where id = p_id
  returning * into n;

  select coalesce(jsonb_object_agg(k, jsonb_build_object('from', to_jsonb(o) -> k, 'to', to_jsonb(n) -> k)), '{}'::jsonb)
    into v_changes
    from unnest(array['variant', 'colour', 'description', 'mileage_km', 'engine_cc']) as k
   where to_jsonb(o) -> k is distinct from to_jsonb(n) -> k;
  if v_changes <> '{}'::jsonb then
    insert into public.admin_log (admin_id, action, target_type, target_id, payload)
    values (auth.uid(), 'listing_edited', 'listing', p_id::text, v_changes);
  end if;
end;
$$;
revoke all on function public.approve_listing(uuid, jsonb) from public, anon;
grant execute on function public.approve_listing(uuid, jsonb) to authenticated;

-- Moderator: what to check before approving. Same chassis on other ads, similar photos on other ads
-- (hash distance 8 or less of 64), and the seller's track record.
create or replace function public.listing_review_info(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.listings%rowtype;
  v_chassis jsonb;
  v_photos jsonb;
  v_seller jsonb;
begin
  if not public.is_moderator() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select * into l from public.listings where id = p_id;
  if not found then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id, 'status', o.status, 'created_at', o.created_at,
           'same_owner', o.owner_id = l.owner_id, 'title', public.listing_title(o.id))
         order by o.created_at desc), '[]'::jsonb)
    into v_chassis
    from public.listings o
   where l.chassis_no is not null and o.chassis_no = l.chassis_no and o.id <> l.id;

  select coalesce(jsonb_agg(m order by (m ->> 'distance')::int), '[]'::jsonb)
    into v_photos
    from (
      select distinct on (o.id) jsonb_build_object(
               'id', o.id, 'status', o.status, 'created_at', o.created_at,
               'same_owner', o.owner_id = l.owner_id, 'title', public.listing_title(o.id),
               'distance', bit_count(('x' || a.phash)::bit(64) # ('x' || b.phash)::bit(64))) as m
        from public.listing_photos a
        join public.listing_photos b on b.listing_id <> a.listing_id and b.phash is not null
        join public.listings o on o.id = b.listing_id
       where a.listing_id = l.id and a.phash is not null
         and bit_count(('x' || a.phash)::bit(64) # ('x' || b.phash)::bit(64)) <= 8
       order by o.id, bit_count(('x' || a.phash)::bit(64) # ('x' || b.phash)::bit(64))
    ) t;

  select jsonb_build_object(
           'joined', p.created_at, 'banned', p.banned,
           'ads', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                     from (select status, count(*) n from public.listings
                            where owner_id = l.owner_id and id <> l.id group by status) s),
           'reports', (select count(*) from public.reports r join public.listings x on x.id = r.listing_id
                        where x.owner_id = l.owner_id))
    into v_seller
    from public.profiles p where p.id = l.owner_id;

  return jsonb_build_object('chassis', v_chassis, 'photos', v_photos, 'seller', v_seller);
end;
$$;
revoke all on function public.listing_review_info(uuid) from public, anon;
grant execute on function public.listing_review_info(uuid) to authenticated;
