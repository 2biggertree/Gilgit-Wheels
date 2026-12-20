-- Ad expiry and renewal: an ad lives 60 days from approval; the seller renews it free with one tap.
alter table public.listings add column expires_at timestamptz;
-- Ads already live get a fresh 60 days.
update public.listings set expires_at = now() + interval '60 days' where status = 'live' and expires_at is null;
create index listings_expiry_idx on public.listings (expires_at) where status = 'live';

-- Guard: stamp expires_at when an ad first goes live; allow renew_listing() to move an expired ad back to live.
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
      -- Editing a live ad sends it back to review unless the dealer is verified.
      if new.status = old.status and old.status = 'live' and not coalesce(v_dealer.verified, false) then
        new.status := 'pending';
      end if;
    elsif public.is_admin() and new.status is distinct from old.status then
      insert into public.admin_log (admin_id, action, target_type, target_id, payload)
      values (auth.uid(), 'listing_' || new.status::text, 'listing', new.id::text,
              jsonb_build_object('from', old.status, 'to', new.status));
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
  new.updated_at := now();
  return new;
end;
$$;


-- Public ads. An ad past its date drops out at once, even before the hourly job marks it expired.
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
  coalesce(dl.whatsapp, pr.whatsapp, pr.phone) as contact_phone,
  dl.name as dealer_name,
  case when ad.dealer_id is not null then dl.slug end as dealer_slug,
  dl.verified as dealer_verified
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


-- Marks live ads past their date as expired. Run hourly (see the schedule below); not callable from the app.
create or replace function public.expire_listings()
returns int
language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  update public.listings set status = 'expired' where status = 'live' and expires_at <= now();
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.expire_listings() from public, anon, authenticated;

-- One tap, free: restarts the 60 days. Allowed once the ad is expired or has 7 days or less left.
create or replace function public.renew_listing(p_id uuid)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  l public.listings%rowtype;
  v_new timestamptz := now() + interval '60 days';
begin
  if auth.uid() is null or public.is_banned() then
    raise exception 'NOT_SIGNED_IN' using errcode = 'P0001';
  end if;
  select * into l from public.listings where id = p_id and owner_id = auth.uid();
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not (l.status = 'expired' or (l.status = 'live' and l.expires_at <= now() + interval '7 days')) then
    raise exception 'RENEW_NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if l.status = 'expired' and (select count(*) from public.listings
       where owner_id = l.owner_id and status in ('pending', 'live')) >= public.owner_ad_limit(l.owner_id) then
    raise exception 'AD_LIMIT' using errcode = 'P0001';
  end if;
  perform set_config('gw.renewing', '1', true);
  update public.listings set status = 'live', expires_at = v_new where id = p_id;
  perform set_config('gw.renewing', '0', true);
  return v_new;
end;
$$;
revoke all on function public.renew_listing(uuid) from public, anon;
grant execute on function public.renew_listing(uuid) to authenticated;

-- Hourly job. pg_cron exists on Supabase; skipped where it is missing (local test database).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expire-listings', '7 * * * *', 'select public.expire_listings()');
  end if;
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end;
$$;
