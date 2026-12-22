-- Tourist car rentals. Partners (rental companies and owners) list vehicles; tourists send a booking request;
-- the owner accepts; the tourist pays the booking fee (the commission, 10% by default) through the normal payment
-- flow; once an admin confirms it, the dates are blocked and both sides see each other's contact.

alter table public.products drop constraint products_kind_check;
alter table public.products add constraint products_kind_check check (kind in ('plan', 'promotion', 'service', 'listing_fee', 'check', 'dealer_promo', 'booking'));
insert into public.products (code, kind, name_en, name_ur, price_pkr, duration_days, sort) values
  ('rental_fee', 'booking', 'Rental booking fee', 'کرایہ بکنگ فیس', 0, 1, 13)   -- the amount is set per booking
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Partners
-- ---------------------------------------------------------------------------
create table public.rental_partners (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null unique references public.profiles (id) on delete cascade,
  kind           text not null check (kind in ('company', 'owner')),
  business_name  text not null check (char_length(btrim(business_name)) between 2 and 80),
  cnic_checked   boolean not null default false,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')),
  commission_pct numeric(4,1) not null default 10 check (commission_pct between 0 and 50),
  flags          int not null default 0,
  note           text,
  created_at     timestamptz not null default now()
);
alter table public.rental_partners enable row level security;
create policy rental_partners_read on public.rental_partners for select using (user_id = auth.uid() or public.is_staff());

-- ---------------------------------------------------------------------------
-- Rental vehicles
-- ---------------------------------------------------------------------------
create table public.rental_listings (
  id               uuid primary key,
  partner_id       uuid not null references public.rental_partners (id) on delete cascade,
  make_id          int  not null references public.makes (id),
  model_id         int  not null references public.models (id),
  year             int  not null check (year between 1990 and 2100),
  vehicle_type     text not null check (vehicle_type in ('car', 'suv_4x4', 'hiace', 'coaster', 'other')),
  seats            int  not null check (seats between 1 and 60),
  driver_mode      text not null check (driver_mode in ('with_driver', 'self_drive', 'both')),
  price_per_day    int  not null check (price_per_day between 500 and 1000000),
  weekly_price_per_day int check (weekly_price_per_day between 500 and 1000000),
  inclusions       text[] not null default '{}' check (inclusions <@ array['driver', 'fuel', 'driver_food_stay']),
  km_limit_per_day int check (km_limit_per_day between 10 and 2000),
  pickup_towns     int[] not null check (cardinality(pickup_towns) between 1 and 12),
  paperwork_status text not null references public.paperwork_statuses (code),
  rules            text check (char_length(rules) <= 1000),
  cancellation_policy text check (char_length(cancellation_policy) <= 1000),
  status           text not null default 'pending' check (status in ('pending', 'live', 'hidden', 'rejected')),
  approved_at      timestamptz,
  reject_note      text,
  created_at       timestamptz not null default now()
);
create index rental_listings_status_idx on public.rental_listings (status, vehicle_type);
create index rental_listings_partner_idx on public.rental_listings (partner_id);
alter table public.rental_listings enable row level security;
create policy rental_listings_read on public.rental_listings for select
  using (public.is_staff() or exists (select 1 from public.rental_partners p where p.id = partner_id and p.user_id = auth.uid()));

create table public.rental_photos (
  id          bigint generated always as identity primary key,
  rental_id   uuid not null references public.rental_listings (id) on delete cascade,
  position    smallint not null,
  path        text not null,
  thumb_path  text not null,
  width       int,
  height      int,
  unique (rental_id, position)
);
alter table public.rental_photos enable row level security;
create policy rental_photos_read on public.rental_photos for select using (true);   -- the files are public; ids are unguessable

-- Days a vehicle cannot be rented: blocked by the owner, or booked.
create table public.rental_blocks (
  id         uuid primary key default gen_random_uuid(),
  rental_id  uuid not null references public.rental_listings (id) on delete cascade,
  from_date  date not null,
  to_date    date not null check (to_date >= from_date),
  reason     text not null check (reason in ('owner', 'booked')),
  booking_id uuid,
  created_at timestamptz not null default now()
);
create index rental_blocks_idx on public.rental_blocks (rental_id, from_date, to_date);
alter table public.rental_blocks enable row level security;
create policy rental_blocks_read on public.rental_blocks for select
  using (public.is_staff() or exists (select 1 from public.rental_listings l join public.rental_partners p on p.id = l.partner_id
                                       where l.id = rental_id and p.user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- Bookings and reviews
-- ---------------------------------------------------------------------------
create table public.rental_bookings (
  id           uuid primary key default gen_random_uuid(),
  rental_id    uuid not null references public.rental_listings (id),
  tourist_id   uuid not null references public.profiles (id),
  from_date    date not null,
  to_date      date not null check (to_date >= from_date),
  days         int  not null check (days between 1 and 60),
  total_pkr    int  not null check (total_pkr > 0),
  fee_pkr      int  not null check (fee_pkr >= 0),
  note         text check (char_length(note) <= 300),
  status       text not null default 'requested'
               check (status in ('requested', 'accepted', 'declined', 'confirmed', 'completed', 'cancelled', 'expired')),
  cancelled_by text check (cancelled_by in ('tourist', 'owner', 'admin')),
  refund_due   boolean not null default false,
  order_id     uuid references public.orders (id),
  respond_by   timestamptz not null,           -- the owner has 12 hours
  pay_by       timestamptz,                    -- set on acceptance
  created_at   timestamptz not null default now()
);
create index rental_bookings_rental_idx  on public.rental_bookings (rental_id, from_date);
create index rental_bookings_tourist_idx on public.rental_bookings (tourist_id, created_at desc);
alter table public.rental_bookings enable row level security;
create policy rental_bookings_read on public.rental_bookings for select
  using (tourist_id = auth.uid() or public.is_staff()
         or exists (select 1 from public.rental_listings l join public.rental_partners p on p.id = l.partner_id
                     where l.id = rental_id and p.user_id = auth.uid()));
alter table public.rental_blocks add constraint rental_blocks_booking_fk foreign key (booking_id) references public.rental_bookings (id) on delete cascade;

create table public.rental_reviews (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.rental_bookings (id) on delete cascade,
  author_id  uuid not null references public.profiles (id),
  by_tourist boolean not null,
  rating     int  not null check (rating between 1 and 5),
  body       text check (char_length(body) <= 500),
  created_at timestamptz not null default now(),
  unique (booking_id, author_id)
);
alter table public.rental_reviews enable row level security;
create policy rental_reviews_read on public.rental_reviews for select using (true);

alter table public.orders add column booking_id uuid references public.rental_bookings (id);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.pk_today() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Asia/Karachi')::date $$;

create or replace function public.rental_title(p_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select concat_ws(' ', mk.name, md.name, l.year::text)
    from public.rental_listings l join public.makes mk on mk.id = l.make_id join public.models md on md.id = l.model_id
   where l.id = p_id
$$;
revoke all on function public.rental_title(uuid) from public, anon, authenticated;

-- True if the vehicle is free for every day from p_from to p_to (an owner block, a booking waiting for its fee or a confirmed trip all count).
create or replace function public.rental_is_free(p_rental uuid, p_from date, p_to date, p_except uuid default null)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.rental_blocks b where b.rental_id = p_rental and b.from_date <= p_to and b.to_date >= p_from)
     and not exists (select 1 from public.rental_bookings k
                      where k.rental_id = p_rental and k.status = 'accepted' and k.id is distinct from p_except
                        and k.from_date <= p_to and k.to_date >= p_from)
$$;
revoke all on function public.rental_is_free(uuid, date, date, uuid) from public, anon, authenticated;

-- Public: the busy day ranges of a vehicle, for its calendar.
create or replace function public.rental_busy(p_rental uuid)
returns table (from_date date, to_date date)
language sql stable security definer set search_path = ''
as $$
  select b.from_date, b.to_date from public.rental_blocks b where b.rental_id = p_rental and b.to_date >= public.pk_today()
  union all
  select k.from_date, k.to_date from public.rental_bookings k
   where k.rental_id = p_rental and k.status = 'accepted' and k.to_date >= public.pk_today()
  order by 1
$$;
grant execute on function public.rental_busy(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public view with ratings, and search
-- ---------------------------------------------------------------------------
create or replace view public.rentals_public as
select l.id, l.make_id, l.model_id, mk.name as make_name, md.name as model_name, l.year, l.vehicle_type, l.seats, l.driver_mode,
       l.price_per_day, l.weekly_price_per_day, l.inclusions, l.km_limit_per_day, l.pickup_towns, l.paperwork_status,
       ps.is_ncp, l.rules, l.cancellation_policy, p.business_name, p.kind as partner_kind, l.created_at,
       (select ph.thumb_path from public.rental_photos ph where ph.rental_id = l.id order by ph.position limit 1) as thumb_path,
       (select round(avg(r.rating)::numeric, 1) from public.rental_reviews r join public.rental_bookings k on k.id = r.booking_id
         where k.rental_id = l.id and r.by_tourist) as rating,
       (select count(*)::int from public.rental_reviews r join public.rental_bookings k on k.id = r.booking_id
         where k.rental_id = l.id and r.by_tourist) as review_count
  from public.rental_listings l
  join public.rental_partners p on p.id = l.partner_id and p.status = 'approved'
  join public.makes mk on mk.id = l.make_id
  join public.models md on md.id = l.model_id
  join public.paperwork_statuses ps on ps.code = l.paperwork_status
 where l.status = 'live';
grant select on public.rentals_public to anon, authenticated;

create or replace function public.search_rentals(
  p_town int default null, p_from date default null, p_to date default null, p_seats int default null,
  p_type text default null, p_mode text default null, p_max_price int default null, p_sort text default 'price'
) returns setof public.rentals_public
language sql stable security definer set search_path = ''
as $$
  select r.* from public.rentals_public r
   where (p_town is null or p_town = any (r.pickup_towns))
     and (p_seats is null or r.seats >= p_seats)
     and (p_type is null or r.vehicle_type = p_type)
     and (p_mode is null or r.driver_mode in (p_mode, 'both'))
     and (p_max_price is null or r.price_per_day <= p_max_price)
     and (p_from is null or p_to is null or public.rental_is_free(r.id, p_from, p_to))
   order by case when p_sort = 'rating' then coalesce(r.rating, 0) end desc nulls last, r.price_per_day, r.created_at desc
   limit 100
$$;
grant execute on function public.search_rentals(int, date, date, int, text, text, int, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Partners: apply and be decided
-- ---------------------------------------------------------------------------
create or replace function public.apply_rental_partner(p_kind text, p_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  if p_kind not in ('company', 'owner') or char_length(btrim(coalesce(p_name, ''))) not between 2 and 80 then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.rental_partners where user_id = auth.uid()) then
    raise exception 'ALREADY_APPLIED' using errcode = 'P0001';
  end if;
  insert into public.rental_partners (user_id, kind, business_name) values (auth.uid(), p_kind, btrim(p_name)) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.apply_rental_partner(text, text) from public, anon;
grant execute on function public.apply_rental_partner(text, text) to authenticated;

-- Admin: approve, reject or suspend a partner; set the commission and the CNIC tick.
create or replace function public.decide_rental_partner(p_id uuid, p_status text, p_commission numeric, p_cnic boolean, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare pr public.rental_partners%rowtype;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if p_status not in ('approved', 'rejected', 'suspended', 'pending') or p_commission not between 0 and 50 then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  select * into pr from public.rental_partners where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  update public.rental_partners
     set status = p_status, commission_pct = p_commission, cnic_checked = coalesce(p_cnic, cnic_checked),
         note = left(nullif(btrim(coalesce(p_note, '')), ''), 300),
         flags = case when p_status = 'approved' and pr.status = 'suspended' then 0 else flags end
   where id = p_id;
  if p_status <> 'approved' then
    update public.rental_listings set status = 'hidden' where partner_id = p_id and status = 'live';
  end if;
  if p_status in ('approved', 'rejected') and pr.status <> p_status then
    perform public.notify(pr.user_id, case p_status when 'approved' then 'rental_partner_approved' else 'rental_partner_rejected' end,
      jsonb_build_object('name', pr.business_name, 'note', left(btrim(coalesce(p_note, '')), 300)), 'rp:' || p_id::text || ':' || p_status);
  end if;
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'rental_partner_' || p_status, 'rental_partner', p_id::text, jsonb_build_object('commission', p_commission));
end;
$$;
revoke all on function public.decide_rental_partner(uuid, text, numeric, boolean, text) from public, anon;
grant execute on function public.decide_rental_partner(uuid, text, numeric, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Rental vehicles: create (waits for review), hide/show, review by staff
-- ---------------------------------------------------------------------------
create or replace function public.create_rental(p_id uuid, p_data jsonb, p_photos jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_partner public.rental_partners%rowtype;
  v_prefix  text := auth.uid()::text || '/r-' || p_id::text || '/';
  v_ncp     boolean;
  v_mode    text := p_data ->> 'driver_mode';
  v_towns   int[];
  v_incl    text[];
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  select * into v_partner from public.rental_partners where user_id = auth.uid();
  if not found or v_partner.status <> 'approved' then raise exception 'NOT_PARTNER' using errcode = 'P0001'; end if;
  if (select count(*) from public.rental_listings where partner_id = v_partner.id) >= 30 then
    raise exception 'TOO_MANY' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) not between 3 and 12 then
    raise exception 'PHOTOS' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_photos) e
              where left(coalesce(e ->> 'path', ''), length(v_prefix)) <> v_prefix
                 or left(coalesce(e ->> 'thumb_path', ''), length(v_prefix)) <> v_prefix) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  select array_agg(x::int) into v_towns from jsonb_array_elements_text(p_data -> 'pickup_towns') x;
  select coalesce(array_agg(x), '{}') into v_incl from jsonb_array_elements_text(coalesce(p_data -> 'inclusions', '[]'::jsonb)) x;
  select is_ncp into v_ncp from public.paperwork_statuses where code = p_data ->> 'paperwork_status';
  if v_ncp is null then raise exception 'INVALID' using errcode = 'P0001'; end if;
  -- NCP vehicles are offered with a driver only, so trips stay inside the permitted area.
  if v_ncp and v_mode <> 'with_driver' then raise exception 'NCP_DRIVER' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.models where id = (p_data ->> 'model_id')::int and make_id = (p_data ->> 'make_id')::int) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if v_towns is null or exists (select 1 from unnest(v_towns) t where not exists (select 1 from public.towns where id = t)) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;

  insert into public.rental_listings (id, partner_id, make_id, model_id, year, vehicle_type, seats, driver_mode, price_per_day,
      weekly_price_per_day, inclusions, km_limit_per_day, pickup_towns, paperwork_status, rules, cancellation_policy)
  values (p_id, v_partner.id, (p_data ->> 'make_id')::int, (p_data ->> 'model_id')::int, (p_data ->> 'year')::int,
      p_data ->> 'vehicle_type', (p_data ->> 'seats')::int, v_mode, (p_data ->> 'price_per_day')::int,
      nullif(p_data ->> 'weekly_price_per_day', '')::int, v_incl, nullif(p_data ->> 'km_limit_per_day', '')::int, v_towns,
      p_data ->> 'paperwork_status', left(nullif(btrim(coalesce(p_data ->> 'rules', '')), ''), 1000),
      left(nullif(btrim(coalesce(p_data ->> 'cancellation_policy', '')), ''), 1000));
  insert into public.rental_photos (rental_id, position, path, thumb_path, width, height)
  select p_id, (t.ord - 1)::smallint, t.e ->> 'path', t.e ->> 'thumb_path', (t.e ->> 'width')::int, (t.e ->> 'height')::int
    from jsonb_array_elements(p_photos) with ordinality as t(e, ord);
  return p_id;
end;
$$;
revoke all on function public.create_rental(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.create_rental(uuid, jsonb, jsonb) to authenticated;

-- Owner: hide or show a vehicle that has been approved before.
create or replace function public.set_rental_visibility(p_id uuid, p_show boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare l public.rental_listings%rowtype;
begin
  select rl.* into l from public.rental_listings rl join public.rental_partners p on p.id = rl.partner_id
   where rl.id = p_id and p.user_id = auth.uid() and p.status = 'approved';
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if p_show and l.approved_at is null then raise exception 'NOT_APPROVED' using errcode = 'P0001'; end if;
  update public.rental_listings set status = case when p_show then 'live' else 'hidden' end
   where id = p_id and status in ('live', 'hidden');
end;
$$;
revoke all on function public.set_rental_visibility(uuid, boolean) from public, anon;
grant execute on function public.set_rental_visibility(uuid, boolean) to authenticated;

-- Staff: approve or reject a vehicle waiting for review.
create or replace function public.review_rental(p_id uuid, p_approve boolean, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare l public.rental_listings%rowtype; v_owner uuid;
begin
  if not public.is_moderator() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select * into l from public.rental_listings where id = p_id for update;
  if not found or l.status not in ('pending', 'rejected', 'hidden') then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'INVALID' using errcode = 'P0001'; end if;
  update public.rental_listings
     set status = case when p_approve then 'live' else 'rejected' end,
         approved_at = case when p_approve then coalesce(approved_at, now()) else approved_at end,
         reject_note = case when p_approve then null else left(btrim(p_note), 300) end
   where id = p_id;
  select user_id into v_owner from public.rental_partners where id = l.partner_id;
  perform public.notify(v_owner, case when p_approve then 'rental_approved' else 'rental_rejected' end,
    jsonb_build_object('title', public.rental_title(p_id), 'rental_id', p_id, 'note', left(btrim(coalesce(p_note, '')), 300)),
    'rl:' || p_id::text || ':' || case when p_approve then 'ok' else 'no' end || ':' || now()::text);
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), case when p_approve then 'rental_approved' else 'rental_rejected' end, 'rental', p_id::text, jsonb_build_object('note', p_note));
end;
$$;
revoke all on function public.review_rental(uuid, boolean, text) from public, anon;
grant execute on function public.review_rental(uuid, boolean, text) to authenticated;

-- Owner: block and unblock days.
create or replace function public.block_rental_dates(p_rental uuid, p_from date, p_to date)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.rental_listings rl join public.rental_partners p on p.id = rl.partner_id
                  where rl.id = p_rental and p.user_id = auth.uid()) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_from < public.pk_today() or p_to > public.pk_today() + 400 then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.rental_blocks b where b.rental_id = p_rental and b.reason = 'booked'
                and b.from_date <= p_to and b.to_date >= p_from) then
    raise exception 'DATES_TAKEN' using errcode = 'P0001';
  end if;
  insert into public.rental_blocks (rental_id, from_date, to_date, reason) values (p_rental, p_from, p_to, 'owner');
end;
$$;
revoke all on function public.block_rental_dates(uuid, date, date) from public, anon;
grant execute on function public.block_rental_dates(uuid, date, date) to authenticated;

create or replace function public.unblock_rental_dates(p_block uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.rental_blocks b using public.rental_listings rl, public.rental_partners p
   where b.id = p_block and b.reason = 'owner' and rl.id = b.rental_id and p.id = rl.partner_id and p.user_id = auth.uid();
end;
$$;
revoke all on function public.unblock_rental_dates(uuid) from public, anon;
grant execute on function public.unblock_rental_dates(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Booking flow
-- ---------------------------------------------------------------------------
create or replace function public.request_booking(p_rental uuid, p_from date, p_to date, p_note text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  l public.rental_listings%rowtype;
  pr public.rental_partners%rowtype;
  v_days int;
  v_rate int;
  v_total int;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  select * into l from public.rental_listings where id = p_rental and status = 'live';
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into pr from public.rental_partners where id = l.partner_id and status = 'approved';
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if pr.user_id = auth.uid() then raise exception 'OWN_VEHICLE' using errcode = 'P0001'; end if;
  -- Pickup must be tomorrow or later (Pakistan time), for at most 60 days, within the next year.
  if p_from is null or p_to is null or p_to < p_from or p_from <= public.pk_today() or p_from > public.pk_today() + 365
     or (p_to - p_from + 1) > 60 then
    raise exception 'DATES' using errcode = 'P0001';
  end if;
  if not public.rental_is_free(p_rental, p_from, p_to) then raise exception 'DATES_TAKEN' using errcode = 'P0001'; end if;
  if (select count(*) from public.rental_bookings where tourist_id = auth.uid() and status in ('requested', 'accepted')) >= 5 then
    raise exception 'TOO_MANY' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.rental_bookings where tourist_id = auth.uid() and rental_id = p_rental
                and status in ('requested', 'accepted') and from_date <= p_to and to_date >= p_from) then
    raise exception 'ALREADY_REQUESTED' using errcode = 'P0001';
  end if;

  v_days  := p_to - p_from + 1;
  v_rate  := case when v_days >= 7 and l.weekly_price_per_day is not null then l.weekly_price_per_day else l.price_per_day end;
  v_total := v_days * v_rate;
  insert into public.rental_bookings (rental_id, tourist_id, from_date, to_date, days, total_pkr, fee_pkr, note, respond_by)
  values (p_rental, auth.uid(), p_from, p_to, v_days, v_total, round(v_total * pr.commission_pct / 100)::int,
          left(nullif(btrim(coalesce(p_note, '')), ''), 300), now() + interval '12 hours')
  returning id into v_id;
  perform public.notify(pr.user_id, 'rental_requested',
    jsonb_build_object('title', public.rental_title(p_rental), 'booking_id', v_id, 'date', p_from), 'bk:' || v_id::text || ':req');
  return v_id;
end;
$$;
revoke all on function public.request_booking(uuid, date, date, text) from public, anon;
grant execute on function public.request_booking(uuid, date, date, text) to authenticated;

-- Owner: accept or decline a request.
create or replace function public.respond_booking(p_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare k public.rental_bookings%rowtype;
begin
  select b.* into k from public.rental_bookings b
    join public.rental_listings rl on rl.id = b.rental_id join public.rental_partners p on p.id = rl.partner_id
   where b.id = p_id and p.user_id = auth.uid() and p.status = 'approved' for update of b;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if k.status <> 'requested' or k.respond_by <= now() then raise exception 'BOOKING_STATE' using errcode = 'P0001'; end if;
  if p_accept then
    if k.from_date <= public.pk_today() or not public.rental_is_free(k.rental_id, k.from_date, k.to_date, k.id) then
      raise exception 'DATES_TAKEN' using errcode = 'P0001';
    end if;
    update public.rental_bookings set status = 'accepted', pay_by = now() + make_interval(hours => public.order_expiry_hours()) where id = p_id;
    perform public.notify(k.tourist_id, 'rental_accepted',
      jsonb_build_object('title', public.rental_title(k.rental_id), 'booking_id', p_id, 'date', k.from_date), 'bk:' || p_id::text || ':acc');
  else
    update public.rental_bookings set status = 'declined' where id = p_id;
    perform public.notify(k.tourist_id, 'rental_declined',
      jsonb_build_object('title', public.rental_title(k.rental_id), 'booking_id', p_id), 'bk:' || p_id::text || ':dec');
  end if;
end;
$$;
revoke all on function public.respond_booking(uuid, boolean) from public, anon;
grant execute on function public.respond_booking(uuid, boolean) to authenticated;

-- Tourist: the order for the booking fee (the commission). The amount comes from the booking, never from the browser.
create or replace function public.create_booking_order(p_booking uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare k public.rental_bookings%rowtype; v_id uuid;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  select * into k from public.rental_bookings where id = p_booking and tourist_id = auth.uid() for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if k.status <> 'accepted' or k.pay_by <= now() then raise exception 'BOOKING_STATE' using errcode = 'P0001'; end if;
  if k.fee_pkr = 0 then raise exception 'INVALID' using errcode = 'P0001'; end if;
  select id into v_id from public.orders
   where booking_id = p_booking and status in ('awaiting_payment', 'rejected', 'submitted') and expires_at > now()
   order by created_at desc limit 1;
  if v_id is not null then return v_id; end if;
  insert into public.orders (ref_code, user_id, product_code, booking_id, amount_pkr, expires_at)
  values (public.new_ref_code(), auth.uid(), 'rental_fee', p_booking, k.fee_pkr, k.pay_by)
  returning id into v_id;
  update public.rental_bookings set order_id = v_id where id = p_booking;
  return v_id;
end;
$$;
revoke all on function public.create_booking_order(uuid) from public, anon;
grant execute on function public.create_booking_order(uuid) to authenticated;

-- Called when an admin confirms the fee: the booking is confirmed and the days are blocked.
create or replace function public.confirm_booking_fee(p_order uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare k public.rental_bookings%rowtype; v_owner uuid;
begin
  select b.* into k from public.rental_bookings b join public.orders o on o.booking_id = b.id where o.id = p_order for update of b;
  if not found then raise exception 'INVALID' using errcode = 'P0001'; end if;
  if k.status <> 'accepted' or not public.rental_is_free(k.rental_id, k.from_date, k.to_date, k.id) then
    raise exception 'DATES_TAKEN' using errcode = 'P0001';
  end if;
  update public.rental_bookings set status = 'confirmed', order_id = p_order where id = k.id;
  insert into public.rental_blocks (rental_id, from_date, to_date, reason, booking_id) values (k.rental_id, k.from_date, k.to_date, 'booked', k.id);
  select p.user_id into v_owner from public.rental_listings rl join public.rental_partners p on p.id = rl.partner_id where rl.id = k.rental_id;
  perform public.notify(k.tourist_id, 'rental_confirmed',
    jsonb_build_object('title', public.rental_title(k.rental_id), 'booking_id', k.id, 'date', k.from_date, 'role', 'tourist'), 'bk:' || k.id::text || ':conf-t');
  perform public.notify(v_owner, 'rental_confirmed',
    jsonb_build_object('title', public.rental_title(k.rental_id), 'booking_id', k.id, 'date', k.from_date, 'role', 'owner'), 'bk:' || k.id::text || ':conf-o');
end;
$$;
revoke all on function public.confirm_booking_fee(uuid) from public, anon, authenticated;

-- Called when an admin refunds the fee: the trip is cancelled and no refund is owed any more.
create or replace function public.booking_fee_refunded(p_order uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.rental_blocks where booking_id in (select id from public.rental_bookings where order_id = p_order);
  update public.rental_bookings
     set refund_due = false,
         status = case when status in ('confirmed', 'accepted') then 'cancelled' else status end,
         cancelled_by = case when status in ('confirmed', 'accepted') then coalesce(cancelled_by, 'admin') else cancelled_by end
   where order_id = p_order;
end;
$$;
revoke all on function public.booking_fee_refunded(uuid) from public, anon, authenticated;

-- Tourist or owner cancels. Tourist 72 hours or more before pickup: the fee is refunded (an admin does it); later: not.
-- The owner cancelling a confirmed trip always owes a refund and earns a flag; 3 flags suspend the partner.
create or replace function public.cancel_booking(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  k public.rental_bookings%rowtype;
  v_owner uuid;
  v_by text;
  v_refund boolean := false;
  v_other uuid;
  v_flags int;
begin
  select * into k from public.rental_bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select p.user_id into v_owner from public.rental_listings rl join public.rental_partners p on p.id = rl.partner_id where rl.id = k.rental_id;
  v_by := case when k.tourist_id = auth.uid() then 'tourist' when v_owner = auth.uid() then 'owner' else null end;
  if v_by is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if k.status not in ('requested', 'accepted', 'confirmed') then raise exception 'BOOKING_STATE' using errcode = 'P0001'; end if;
  if k.status = 'confirmed' and k.from_date <= public.pk_today() then raise exception 'BOOKING_STATE' using errcode = 'P0001'; end if;

  if k.status = 'confirmed' then
    v_refund := v_by = 'owner' or ((k.from_date::timestamp at time zone 'Asia/Karachi') - now() >= interval '72 hours');
    delete from public.rental_blocks where booking_id = k.id;
  end if;
  update public.rental_bookings set status = 'cancelled', cancelled_by = v_by, refund_due = v_refund where id = k.id;
  -- An unpaid fee order is no longer payable.
  update public.orders set expires_at = least(expires_at, now()) where booking_id = k.id and status in ('awaiting_payment', 'rejected');

  if v_by = 'owner' and k.status = 'confirmed' then
    update public.rental_partners set flags = flags + 1 where user_id = v_owner returning flags into v_flags;
    if v_flags >= 3 then
      update public.rental_partners set status = 'suspended' where user_id = v_owner;
      update public.rental_listings set status = 'hidden'
       where partner_id = (select id from public.rental_partners where user_id = v_owner) and status = 'live';
    end if;
  end if;
  v_other := case when v_by = 'tourist' then v_owner else k.tourist_id end;
  perform public.notify(v_other, 'rental_cancelled',
    jsonb_build_object('title', public.rental_title(k.rental_id), 'booking_id', k.id, 'by', v_by, 'refund', v_refund), 'bk:' || k.id::text || ':cancel');
end;
$$;
revoke all on function public.cancel_booking(uuid) from public, anon;
grant execute on function public.cancel_booking(uuid) to authenticated;

-- Both sides see each other's contact once the fee is confirmed.
create or replace function public.booking_contacts(p_id uuid)
returns table (tourist_name text, tourist_phone text, owner_name text, owner_phone text)
language plpgsql stable security definer set search_path = ''
as $$
declare k public.rental_bookings%rowtype; v_owner uuid;
begin
  select * into k from public.rental_bookings where id = p_id;
  if not found or k.status not in ('confirmed', 'completed') then return; end if;
  select p.user_id into v_owner from public.rental_listings rl join public.rental_partners p on p.id = rl.partner_id where rl.id = k.rental_id;
  if not (auth.uid() in (k.tourist_id, v_owner) or public.is_staff()) then return; end if;
  return query
    select t.full_name, coalesce(t.whatsapp, t.phone), o.full_name, coalesce(o.whatsapp, o.phone)
      from public.profiles t, public.profiles o where t.id = k.tourist_id and o.id = v_owner;
end;
$$;
revoke all on function public.booking_contacts(uuid) from public, anon;
grant execute on function public.booking_contacts(uuid) to authenticated;

-- After the trip both sides may rate it.
create or replace function public.review_booking(p_id uuid, p_rating int, p_body text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare k public.rental_bookings%rowtype; v_owner uuid; v_by_tourist boolean; v_n int;
begin
  select * into k from public.rental_bookings where id = p_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select p.user_id into v_owner from public.rental_listings rl join public.rental_partners p on p.id = rl.partner_id where rl.id = k.rental_id;
  if auth.uid() = k.tourist_id then v_by_tourist := true;
  elsif auth.uid() = v_owner then v_by_tourist := false;
  else raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if k.status not in ('confirmed', 'completed') or k.to_date >= public.pk_today() then raise exception 'BOOKING_STATE' using errcode = 'P0001'; end if;
  if p_rating not between 1 and 5 then raise exception 'INVALID' using errcode = 'P0001'; end if;
  insert into public.rental_reviews (booking_id, author_id, by_tourist, rating, body)
  values (p_id, auth.uid(), v_by_tourist, p_rating, left(nullif(btrim(coalesce(p_body, '')), ''), 500))
  on conflict (booking_id, author_id) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'ALREADY_REVIEWED' using errcode = 'P0001'; end if;
end;
$$;
revoke all on function public.review_booking(uuid, int, text) from public, anon;
grant execute on function public.review_booking(uuid, int, text) to authenticated;

-- Hourly: requests nobody answered in 12 hours and accepted bookings whose fee was never paid lapse; finished trips complete.
create or replace function public.expire_bookings()
returns int
language plpgsql security definer set search_path = ''
as $$
declare k record; v_n int := 0;
begin
  for k in
    select b.id, b.tourist_id, b.rental_id from public.rental_bookings b
     where (b.status = 'requested' and b.respond_by <= now())
        or (b.status = 'accepted' and b.pay_by <= now()
            and not exists (select 1 from public.orders o where o.booking_id = b.id and o.status in ('submitted', 'confirmed')))
     for update of b skip locked
  loop
    update public.rental_bookings set status = 'expired' where id = k.id;
    update public.orders set expires_at = least(expires_at, now()) where booking_id = k.id and status in ('awaiting_payment', 'rejected');
    perform public.notify(k.tourist_id, 'rental_expired',
      jsonb_build_object('title', public.rental_title(k.rental_id), 'booking_id', k.id), 'bk:' || k.id::text || ':exp');
    v_n := v_n + 1;
  end loop;
  update public.rental_bookings set status = 'completed' where status = 'confirmed' and to_date < public.pk_today();
  return v_n;
end;
$$;
revoke all on function public.expire_bookings() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expire-bookings', '17 * * * *', 'select public.expire_bookings()');
  end if;
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;


-- Payments: a confirmed booking fee confirms the booking; a refund cancels it.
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
  cr public.check_requests%rowtype;
  v_owner uuid;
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

  elsif p.kind = 'dealer_promo' then
    if o.dealer_id is null then raise exception 'NO_DEALER' using errcode = 'P0001'; end if;
    -- A second promotion starts when the running one ends.
    select coalesce(max(ends_at), now()) into v_start from public.dealer_promotions
     where dealer_id = o.dealer_id and ends_at > now();
    insert into public.dealer_promotions (dealer_id, starts_at, ends_at, order_id)
    values (o.dealer_id, v_start, v_start + make_interval(days => p.duration_days), o.id);

  elsif p.kind = 'booking' then
    perform public.confirm_booking_fee(o.id);

  elsif p.kind = 'listing_fee' then
    if o.listing_id is null then raise exception 'INVALID' using errcode = 'P0001'; end if;
    -- The ad enters the review queue (a verified dealer's ad goes straight live).
    update public.listings l
       set fee_status = 'paid', fee_paid_pkr = o.amount_pkr,
           status = case when l.status = 'pending' and exists (select 1 from public.dealers d where d.id = l.dealer_id and d.verified)
                         then 'live'::public.listing_status else l.status end
     where l.id = o.listing_id and l.fee_status = 'unpaid';

  elsif p.kind = 'check' then
    -- Paid: the request joins the staff queue; for an inspection the seller is told and asked to agree a time.
    update public.check_requests set status = 'paid', paid_at = now()
     where order_id = o.id and status = 'awaiting_payment'
    returning * into cr;
    if found and cr.kind = 'inspection' then
      select owner_id into v_owner from public.listings where id = cr.listing_id;
      if v_owner is not null then
        perform public.notify(v_owner, 'check_requested',
          jsonb_build_object('listing_id', cr.listing_id, 'title', public.listing_title(cr.listing_id), 'date', cr.preferred_date), cr.id::text);
      end if;
    end if;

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
  update public.dealer_promotions
     set starts_at = least(starts_at, now()), ends_at = least(ends_at, now())
   where order_id = o.id;
  perform public.booking_fee_refunded(o.id);
  update public.service_requests set status = 'cancelled' where order_id = o.id and status = 'queued';
  update public.check_requests set status = 'cancelled' where order_id = o.id and status in ('awaiting_payment', 'paid', 'assigned');
  -- A refunded ad fee puts the ad back to waiting for payment.
  update public.listings
     set fee_status = 'unpaid', fee_paid_pkr = null,
         status = case when status in ('live', 'pending', 'rejected') then 'pending'::public.listing_status else status end
   where id = o.listing_id and fee_status = 'paid'
     and exists (select 1 from public.products where code = o.product_code and kind = 'listing_fee');
  update public.orders
     set status = 'refunded', note = left(btrim(coalesce(p_note, '')), 300), decided_at = now(), decided_by = auth.uid()
   where id = o.id;
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'order_refunded', 'order', o.id::text, jsonb_build_object('ref', o.ref_code, 'note', p_note));
end;
$$;
