-- Assisted listing: staff post an ad for a seller who sent the details on WhatsApp. The ad is live under the
-- staff member's account, shows the seller's phone number, and carries a one-time claim link the staff send to
-- the seller (on WhatsApp). The seller opens it, logs in or signs up, and the ad becomes theirs.

alter table public.listings
  add column posted_by     uuid references public.profiles (id),
  add column contact_phone text check (contact_phone is null or contact_phone ~ '^\+923[0-9]{9}$');

create or replace view public.listings_public as
select
  l.id, l.dealer_id, l.seller_type,
  l.make_id, mk.name as make_name, mk.slug as make_slug,
  l.model_id, md.name as model_name, md.slug as model_slug,
  l.variant, l.year, l.mileage_km, l.engine_cc, l.fuel, l.transmission,
  l.body_type, l.colour, l.drive, l.price_pkr, l.negotiable,
  l.town_id, t.slug as town_slug, t.name_en as town_en, t.name_ur as town_ur,
  d.id as district_id, d.slug as district_slug, d.name_en as district_en, d.name_ur as district_ur,
  l.paperwork_status, ps.label_en as paperwork_en, ps.label_ur as paperwork_ur, ps.is_ncp,
  ps.drive_note_en, ps.drive_note_ur, ps.allowed_district_ids,
  l.registration_area,
  case when l.chassis_no is null then null
       else repeat('•', greatest(char_length(l.chassis_no) - 4, 0)) || right(l.chassis_no, 4) end as chassis_masked,
  l.description, l.status, l.published_at, l.updated_at, l.tsv,
  (select p.thumb_path from public.listing_photos p where p.listing_id = l.id order by p.position limit 1) as cover_thumb,
  coalesce(l.contact_phone, dl.whatsapp, pr.whatsapp, pr.phone) as contact_phone,
  dl.name as dealer_name,
  case when ad.dealer_id is not null then dl.slug end as dealer_slug,
  dl.verified as dealer_verified,
  coalesce((select max(case pm.kind when 'featured' then 2 else 1 end)
              from public.promotions pm
             where pm.listing_id = l.id and pm.paused_at is null
               and pm.starts_at <= now() and now() < pm.ends_at), 0) as promo_rank
from public.listings l
join public.makes mk on mk.id = l.make_id
join public.models md on md.id = l.model_id
join public.towns t on t.id = l.town_id
join public.districts d on d.id = t.district_id
join public.paperwork_statuses ps on ps.code = l.paperwork_status
join public.profiles pr on pr.id = l.owner_id
left join public.dealers dl on dl.id = l.dealer_id
left join public.active_dealers ad on ad.dealer_id = dl.id
where l.status in ('live', 'sold') and not pr.banned
  and (l.status = 'sold' or l.expires_at is null or l.expires_at > now())
  and (l.status = 'sold' or (
        select count(*) from public.listings n
        where n.owner_id = l.owner_id and n.status = 'live'
          and (n.published_at, n.id) > (l.published_at, l.id)
      ) < public.owner_ad_limit(l.owner_id));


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
    -- Every new ad pays a fee, except staff and dealers on a running plan. Nothing goes live unpaid.
    new.fee_paid_pkr := null;
    new.fee_status := case when public.is_staff() or public.ad_fee_waived(new.owner_id) then 'exempt' else 'unpaid' end;
    if not public.is_staff() then
      -- Verified dealers publish straight away; everyone else waits for approval.
      new.status := case when new.fee_status = 'exempt' and coalesce(v_dealer.verified, false) then 'live' else 'pending' end::public.listing_status;
    end if;
  else
    if coalesce(current_setting('gw.claiming', true), '') = '1' then
      -- A seller claiming an ad staff posted for them: the ad becomes theirs, dealer or private.
      new.dealer_id   := v_dealer.id;
      new.seller_type := case when v_dealer.id is null then 'private' else 'dealer' end::public.seller_type;
    else
      new.owner_id    := old.owner_id;
      new.dealer_id   := old.dealer_id;
      new.seller_type := old.seller_type;
    end if;
    new.created_at  := old.created_at;
    if not public.is_staff() then
      -- Sellers cannot touch the fee state, and cannot raise the price into a dearer fee band after paying.
      new.fee_status   := old.fee_status;
      new.fee_paid_pkr := old.fee_paid_pkr;
      if old.fee_status = 'paid' and public.ad_fee_for(new.price_pkr) > coalesce(old.fee_paid_pkr, 0) then
        raise exception 'FEE_TIER' using errcode = 'P0001';
      end if;
    end if;

    if not (public.is_staff() or coalesce(current_setting('gw.renewing', true), '') = '1'
            or coalesce(current_setting('gw.claiming', true), '') = '1') then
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
  if new.status = 'live' and new.fee_status = 'unpaid' then
    raise exception 'FEE_UNPAID' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.set_listing_photos(p_listing uuid, p_photos jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  prefix text := auth.uid()::text || '/' || p_listing::text || '/';
  posted_by uuid;
begin
  if not exists (select 1 from public.listings
                 where id = p_listing and owner_id = auth.uid() and status in ('pending', 'live', 'rejected')) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) not between 1 and 12 then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  -- An ad staff posted for the seller keeps its photos in the staff member's folder.
  select l.posted_by into posted_by from public.listings l where l.id = p_listing;
  if exists (select 1 from jsonb_array_elements(p_photos) as e
             where not (left(coalesce(e ->> 'path', ''), length(prefix)) = prefix
                        or (posted_by is not null and left(coalesce(e ->> 'path', ''), 74) = posted_by::text || '/' || p_listing::text || '/'))
                or not (left(coalesce(e ->> 'thumb_path', ''), length(prefix)) = prefix
                        or (posted_by is not null and left(coalesce(e ->> 'thumb_path', ''), 74) = posted_by::text || '/' || p_listing::text || '/'))) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;

  delete from public.listing_photos where listing_id = p_listing;
  insert into public.listing_photos (listing_id, position, path, thumb_path, width, height, phash)
  select p_listing, (t.ord - 1)::smallint, t.e ->> 'path', t.e ->> 'thumb_path',
         (t.e ->> 'width')::int, (t.e ->> 'height')::int, nullif(t.e ->> 'phash', '')
  from jsonb_array_elements(p_photos) with ordinality as t(e, ord);
end;
$$;

create table public.ad_claims (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references public.listings (id) on delete cascade,
  token_hash   text not null unique,
  seller_name  text check (seller_name is null or char_length(seller_name) <= 80),
  seller_phone text,
  created_by   uuid not null references public.profiles (id),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '14 days',
  claimed_by   uuid references public.profiles (id),
  claimed_at   timestamptz
);
create index ad_claims_listing_idx on public.ad_claims (listing_id, created_at desc);
alter table public.ad_claims enable row level security;
create policy ad_claims_read on public.ad_claims for select using (public.is_moderator());

-- Staff: make a claim link for an ad they posted for a seller. The link is shown once; only its hash is stored.
create or replace function public.create_ad_claim(p_listing uuid, p_name text, p_phone text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.is_moderator() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.listings where id = p_listing and posted_by is not null and status <> 'deleted') then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.ad_claims where listing_id = p_listing and claimed_at is not null) then
    raise exception 'ALREADY_CLAIMED' using errcode = 'P0001';
  end if;
  insert into public.ad_claims (listing_id, token_hash, seller_name, seller_phone, created_by)
  values (p_listing, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), left(btrim(coalesce(p_name, '')), 80), p_phone, auth.uid());
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'assisted_claim_link', 'listing', p_listing::text, '{}'::jsonb);
  return v_token;
end;
$$;
revoke execute on function public.create_ad_claim(uuid, text, text) from public, anon;
grant execute on function public.create_ad_claim(uuid, text, text) to authenticated;

-- What a claim link points at, for the page that asks "claim this ad?" (nothing private).
create or replace function public.ad_claim_info(p_token text)
returns table (listing_id uuid, title text)
language sql stable security definer set search_path = ''
as $$
  select c.listing_id, public.listing_title(c.listing_id)
    from public.ad_claims c
   where c.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and c.claimed_at is null and c.expires_at > now();
$$;
revoke execute on function public.ad_claim_info(text) from public, anon;
grant execute on function public.ad_claim_info(text) to authenticated;

-- The seller: the ad becomes theirs.
create or replace function public.claim_listing(p_token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  c public.ad_claims%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  select * into c from public.ad_claims
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and claimed_at is null and expires_at > now()
   for update;
  if not found then raise exception 'CLAIM_INVALID' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.listings where id = c.listing_id and status <> 'deleted') then
    raise exception 'CLAIM_INVALID' using errcode = 'P0001';
  end if;
  if (select count(*) from public.listings where owner_id = auth.uid() and status in ('pending', 'live')) >= public.owner_ad_limit(auth.uid()) then
    raise exception 'AD_LIMIT' using errcode = 'P0001';
  end if;
  perform set_config('gw.claiming', '1', true);
  update public.listings set owner_id = auth.uid() where id = c.listing_id;
  perform set_config('gw.claiming', '', true);
  update public.ad_claims set claimed_by = auth.uid(), claimed_at = now() where id = c.id;
  perform public.notify(c.created_by, 'assisted_claimed',
    jsonb_build_object('listing_id', c.listing_id, 'title', public.listing_title(c.listing_id)), c.id::text);
  return c.listing_id;
end;
$$;
revoke execute on function public.claim_listing(text) from public, anon;
grant execute on function public.claim_listing(text) to authenticated;
