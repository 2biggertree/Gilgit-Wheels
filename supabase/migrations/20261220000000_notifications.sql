-- In-app notifications (the bell). Rows are written only by triggers and the hourly job below;
-- the app renders the text from type + data in the reader's language. SMS comes later and plugs in here.

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null,
  data       jsonb not null default '{}'::jsonb,
  dedupe_key text,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
-- A job that runs every hour must not repeat itself.
create unique index notifications_dedupe_idx on public.notifications (user_id, type, dedupe_key) where dedupe_key is not null;

alter table public.notifications enable row level security;
create policy notifications_read on public.notifications for select using (user_id = auth.uid());

create or replace function public.notify(p_user uuid, p_type text, p_data jsonb, p_key text default null)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (user_id, type, data, dedupe_key)
  values (p_user, p_type, coalesce(p_data, '{}'::jsonb), p_key)
  on conflict do nothing;
$$;
revoke all on function public.notify(uuid, text, jsonb, text) from public, anon, authenticated;

create or replace function public.listing_title(p_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select concat_ws(' ', mk.name, md.name, l.variant, l.year::text)
    from public.listings l
    join public.makes mk on mk.id = l.make_id
    join public.models md on md.id = l.model_id
   where l.id = p_id;
$$;
revoke all on function public.listing_title(uuid) from public, anon, authenticated;

-- Marks everything of the signed-in user as read.
create or replace function public.mark_notifications_read()
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;
revoke all on function public.mark_notifications_read() from public, anon;
grant execute on function public.mark_notifications_read() to authenticated;

-- The price shown publicly, so "price dropped" is sent when a cheaper ad is approved, not at edit time.
alter table public.listings add column live_price_pkr int;
update public.listings set live_price_pkr = price_pkr where status = 'live';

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
  -- The price buyers last saw (an edit under review keeps the old one until it is approved).
  if new.status = 'live' then
    new.live_price_pkr := new.price_pkr;
  end if;
  new.updated_at := now();
  return new;
end;
$$;



-- Ads: approved, hidden by staff, and what happened to a favourite (sold, cheaper).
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
create trigger listings_notify after update of status, price_pkr on public.listings
  for each row execute function public.listings_notify();

-- Payments: confirmed, rejected (with the reason), refunded.
create or replace function public.orders_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status in ('confirmed', 'rejected', 'refunded') and new.status is distinct from old.status then
    perform public.notify(new.user_id, 'payment_' || new.status,
      jsonb_build_object('order_id', new.id, 'ref', new.ref_code, 'product_code', new.product_code,
                         'note', new.note, 'listing_id', new.listing_id,
                         'title', case when new.listing_id is null then null else public.listing_title(new.listing_id) end));
  end if;
  return new;
end;
$$;
create trigger orders_notify after update of status on public.orders
  for each row execute function public.orders_notify();

-- Dealer badge.
create or replace function public.dealers_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.verified and not old.verified then
    perform public.notify(new.owner_id, 'dealer_verified', jsonb_build_object('name', new.name));
  end if;
  return new;
end;
$$;
create trigger dealers_notify after update of verified on public.dealers
  for each row execute function public.dealers_notify();

-- The hourly job (already scheduled as expire-listings): now also warns before things end
-- and tidies old notifications. Returns how many ads it expired.
create or replace function public.expire_listings()
returns int
language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  -- Ads that end within 3 days.
  insert into public.notifications (user_id, type, data, dedupe_key)
  select l.owner_id, 'ad_expiring',
         jsonb_build_object('listing_id', l.id, 'title', public.listing_title(l.id), 'expires_at', l.expires_at),
         l.id::text || ':' || extract(epoch from l.expires_at)::bigint::text
    from public.listings l
   where l.status = 'live' and l.expires_at > now() and l.expires_at <= now() + interval '3 days'
  on conflict do nothing;

  -- Promotions and plans that end within 2 days.
  insert into public.notifications (user_id, type, data, dedupe_key)
  select l.owner_id, 'promotion_ending',
         jsonb_build_object('listing_id', l.id, 'title', public.listing_title(l.id), 'kind', pm.kind, 'ends_at', pm.ends_at),
         pm.id::text
    from public.promotions pm join public.listings l on l.id = pm.listing_id
   where pm.paused_at is null and pm.ends_at > now() and pm.ends_at <= now() + interval '2 days' and l.status = 'live'
     and not exists (select 1 from public.promotions n where n.listing_id = pm.listing_id and n.kind = pm.kind and n.starts_at >= pm.ends_at)
  on conflict do nothing;

  insert into public.notifications (user_id, type, data, dedupe_key)
  select d.owner_id, 'plan_ending', jsonb_build_object('product_code', s.product_code, 'ends_at', s.ends_at), s.id::text
    from public.dealer_subscriptions s join public.dealers d on d.id = s.dealer_id
   where s.ends_at > now() and s.ends_at <= now() + interval '2 days'
     and not exists (select 1 from public.dealer_subscriptions n where n.dealer_id = s.dealer_id and n.ends_at > s.ends_at)
  on conflict do nothing;

  with changed as (
    update public.listings set status = 'expired'
     where status = 'live' and expires_at <= now()
    returning id, owner_id
  ), told as (
    insert into public.notifications (user_id, type, data, dedupe_key)
    select c.owner_id, 'ad_expired', jsonb_build_object('listing_id', c.id, 'title', public.listing_title(c.id)),
           c.id::text || ':expired:' || extract(epoch from clock_timestamp())::text
      from changed c
    on conflict do nothing
    returning 1
  )
  select count(*) into n from changed;

  delete from public.notifications where created_at < now() - interval '90 days';
  return n;
end;
$$;
revoke all on function public.expire_listings() from public, anon, authenticated;
