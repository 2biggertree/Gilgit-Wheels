-- Promotions: top placement and home-page featured ads (7 days each), and the Instagram post queue.
-- Bought through the same manual-payment orders as dealer plans.

alter table public.orders add column listing_id uuid references public.listings (id) on delete set null;

insert into public.products (code, kind, name_en, name_ur, price_pkr, duration_days, listing_limit, sort) values
  ('promo_top',        'promotion', 'Top placement',  'ٹاپ پلیسمنٹ',      500, 7, null, 10),
  ('promo_featured',   'promotion', 'Featured ad',    'نمایاں اشتہار',   1000, 7, null, 11),
  ('service_instagram','service',   'Instagram post', 'انسٹاگرام پوسٹ',  1500, 1, null, 12);

-- One row per paid promotion. A promotion pauses while its ad is not live (the days left are kept).
create table public.promotions (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  kind       text not null check (kind in ('top', 'featured')),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null check (ends_at >= starts_at),
  paused_at  timestamptz,
  order_id   uuid unique references public.orders (id)
);
create index promotions_listing_idx on public.promotions (listing_id, kind, ends_at desc);

create table public.service_requests (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null unique references public.orders (id),
  listing_id uuid not null references public.listings (id) on delete cascade,
  kind       text not null check (kind in ('instagram')),
  status     text not null default 'queued' check (status in ('queued', 'done', 'cancelled')),
  created_at timestamptz not null default now(),
  done_at    timestamptz,
  done_by    uuid references public.profiles (id)
);
create index service_requests_queue_idx on public.service_requests (status, created_at);

alter table public.promotions      enable row level security;
alter table public.service_requests enable row level security;
create policy promotions_read on public.promotions for select using (public.is_admin() or public.owns_listing(listing_id));
create policy service_requests_read on public.service_requests for select using (public.is_admin() or public.owns_listing(listing_id));

-- Pause when the ad stops being live; resume (shifting the dates by the time paused) when it is live again.
create or replace function public.promotions_follow_listing()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'live' and new.status <> 'live' then
    update public.promotions set paused_at = now() where listing_id = new.id and paused_at is null and ends_at > now();
  elsif old.status <> 'live' and new.status = 'live' then
    update public.promotions
       set starts_at = case when starts_at > paused_at then starts_at + (now() - paused_at) else starts_at end,
           ends_at = ends_at + (now() - paused_at),
           paused_at = null
     where listing_id = new.id and paused_at is not null;
  end if;
  return new;
end;
$$;
create trigger promotions_follow_listing after update of status on public.listings
  for each row when (old.status is distinct from new.status) execute function public.promotions_follow_listing();

-- Orders can now be for one of the owner's ads.
drop function public.create_order(text);
create or replace function public.create_order(p_product text, p_listing uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_prod   public.products%rowtype;
  v_dealer uuid;
  v_id     uuid;
begin
  if v_user is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  select * into v_prod from public.products where code = p_product and active;
  if not found then raise exception 'INVALID' using errcode = 'P0001'; end if;

  select id into v_dealer from public.dealers where owner_id = v_user;
  if v_prod.kind = 'plan' then
    if v_dealer is null then raise exception 'NO_DEALER' using errcode = 'P0001'; end if;
    p_listing := null;
  elsif not exists (select 1 from public.listings
                     where id = p_listing and owner_id = v_user and status in ('live', 'pending')) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  -- Tapping twice (or coming back later) reuses the open order for the same product and ad.
  select id into v_id from public.orders
   where user_id = v_user and product_code = p_product and listing_id is not distinct from p_listing
     and status = 'awaiting_payment' and expires_at > now()
   order by created_at desc limit 1;
  if v_id is not null then return v_id; end if;

  if (select count(*) from public.orders
       where user_id = v_user and status = 'awaiting_payment' and expires_at > now()) >= 5 then
    raise exception 'TOO_MANY_ORDERS' using errcode = 'P0001';
  end if;

  insert into public.orders (ref_code, user_id, product_code, dealer_id, listing_id, amount_pkr, expires_at)
  values (public.new_ref_code(), v_user, p_product, v_dealer, p_listing, v_prod.price_pkr,
          now() + make_interval(hours => public.order_expiry_hours()))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.create_order(text, uuid) from public, anon;
grant execute on function public.create_order(text, uuid) to authenticated;

-- Payment confirmed: start the plan, promotion or Instagram post.
create or replace function public.confirm_order(p_order uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.orders%rowtype;
  p public.products%rowtype;
  tail public.dealer_subscriptions%rowtype;
  has_tail boolean;
  start_at timestamptz := now();
  days numeric;
  remaining numeric;
  old_per_day numeric;
  new_per_day numeric;
  v_kind text;
  v_start timestamptz;
  v_live boolean;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'submitted' then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  select * into p from public.products where code = o.product_code;

  if p.kind = 'plan' then
    if o.dealer_id is null then raise exception 'NO_DEALER' using errcode = 'P0001'; end if;
    days := p.duration_days;
    select * into tail from public.dealer_subscriptions
     where dealer_id = o.dealer_id and ends_at > now() order by ends_at desc limit 1;
    has_tail := found;
    if has_tail then
      if tail.product_code = p.code then
        -- Renewing the same plan adds the days on.
        start_at := tail.ends_at;
      else
        -- Switching plan: the unused days are credited at the old plan's daily price.
        select coalesce(sum(extract(epoch from (ends_at - greatest(starts_at, now()))) / 86400), 0) into remaining
          from public.dealer_subscriptions where dealer_id = o.dealer_id and ends_at > now();
        select oo.amount_pkr::numeric / pp.duration_days into old_per_day
          from public.orders oo join public.products pp on pp.code = oo.product_code where oo.id = tail.order_id;
        new_per_day := o.amount_pkr::numeric / p.duration_days;
        if new_per_day > 0 then
          days := days + round(remaining * coalesce(old_per_day, 0) / new_per_day);
        end if;
        update public.dealer_subscriptions
           set starts_at = least(starts_at, now()), ends_at = now()
         where dealer_id = o.dealer_id and ends_at > now();
      end if;
    end if;
    insert into public.dealer_subscriptions (dealer_id, product_code, listing_limit, starts_at, ends_at, order_id)
    values (o.dealer_id, p.code, p.listing_limit, start_at, start_at + make_interval(days => days::int), o.id);

  elsif p.kind = 'promotion' then
    if o.listing_id is null then raise exception 'INVALID' using errcode = 'P0001'; end if;
    v_kind := case p.code when 'promo_featured' then 'featured' else 'top' end;
    -- A second promotion of the same kind starts when the running one ends.
    select coalesce(max(ends_at), now()) into v_start from public.promotions
     where listing_id = o.listing_id and kind = v_kind and ends_at > now();
    select (status = 'live') into v_live from public.listings where id = o.listing_id;
    insert into public.promotions (listing_id, kind, starts_at, ends_at, order_id, paused_at)
    values (o.listing_id, v_kind, v_start, v_start + make_interval(days => p.duration_days), o.id,
            case when coalesce(v_live, false) then null else now() end);

  elsif p.kind = 'service' then
    if o.listing_id is null then raise exception 'INVALID' using errcode = 'P0001'; end if;
    insert into public.service_requests (order_id, listing_id, kind) values (o.id, o.listing_id, 'instagram');
  end if;

  update public.orders set status = 'confirmed', decided_at = now(), decided_by = auth.uid(), note = null where id = o.id;
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'order_confirmed', 'order', o.id::text,
          jsonb_build_object('ref', o.ref_code, 'product', o.product_code, 'amount', o.amount_pkr));
end;
$$;


-- Money returned: the plan or promotion ends now, a queued post is cancelled.
create or replace function public.refund_order(p_order uuid, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare o public.orders%rowtype;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'confirmed' then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  update public.dealer_subscriptions
     set starts_at = least(starts_at, now()), ends_at = least(ends_at, now())
   where order_id = o.id;
  update public.promotions
     set starts_at = least(starts_at, now()), ends_at = least(ends_at, now())
   where order_id = o.id;
  update public.service_requests set status = 'cancelled' where order_id = o.id and status = 'queued';
  update public.orders
     set status = 'refunded', note = left(btrim(coalesce(p_note, '')), 300), decided_at = now(), decided_by = auth.uid()
   where id = o.id;
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'order_refunded', 'order', o.id::text, jsonb_build_object('ref', o.ref_code, 'note', p_note));
end;
$$;


-- Staff: the Instagram post is up.
create or replace function public.mark_service_done(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  update public.service_requests set status = 'done', done_at = now(), done_by = auth.uid()
   where id = p_id and status = 'queued';
  if not found then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'service_done', 'service_request', p_id::text, '{}'::jsonb);
end;
$$;
revoke execute on function public.mark_service_done(uuid) from public, anon;
grant execute on function public.mark_service_done(uuid) to authenticated;

-- Public ads carry promo_rank: 2 featured, 1 top placement, 0 none (running promotions only).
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


