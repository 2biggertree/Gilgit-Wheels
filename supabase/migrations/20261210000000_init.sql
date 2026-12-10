-- GilgitWheels: initial schema, row-level security and business rules.
-- Legal rules (which paperwork status may be posted / driven where) live in
-- the paperwork_statuses table so they can change without a code deploy.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role         as enum ('user', 'dealer', 'admin');
create type public.listing_status    as enum ('pending', 'live', 'hidden', 'sold', 'deleted');
create type public.seller_type       as enum ('dealer', 'private');
create type public.fuel_type         as enum ('petrol', 'diesel', 'hybrid', 'electric', 'cng', 'lpg');
create type public.transmission_type as enum ('manual', 'automatic');
create type public.body_type         as enum ('sedan', 'hatchback', 'suv', 'jeep', 'pickup', 'van', 'crossover', 'coupe', 'truck', 'other');
create type public.drive_type        as enum ('2wd', '4wd');
create type public.registration_area as enum ('gb', 'kp', 'punjab', 'sindh', 'balochistan', 'islamabad', 'ajk', 'none');
create type public.report_status     as enum ('open', 'actioned', 'dismissed');

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------
create table public.districts (
  id       serial primary key,
  slug     text not null unique,
  name_en  text not null,
  name_ur  text not null,
  region   text not null check (region in ('GB', 'KP'))
);

create table public.towns (
  id          serial primary key,
  district_id int  not null references public.districts (id),
  slug        text not null unique,
  name_en     text not null,
  name_ur     text not null
);
create index towns_district_idx on public.towns (district_id);

create table public.makes (
  id   serial primary key,
  slug text not null unique,
  name text not null
);

create table public.models (
  id            serial primary key,
  make_id       int  not null references public.makes (id),
  slug          text not null,
  name          text not null,
  is_ncp_common boolean not null default false,
  unique (make_id, slug)
);

-- One row per paperwork status. allowed_district_ids = null means "anywhere".
create table public.paperwork_statuses (
  code                 text primary key,
  label_en             text not null,
  label_ur             text not null,
  is_ncp               boolean not null default false,
  drive_note_en        text not null,
  drive_note_ur        text not null,
  allowed_district_ids int[],
  sort                 smallint not null default 0
);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  phone      text unique,
  full_name  text,
  role       public.user_role not null default 'user',
  banned     boolean not null default false,
  locale     text not null default 'en' check (locale in ('en', 'ur')),
  created_at timestamptz not null default now()
);

create table public.dealers (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null unique references public.profiles (id) on delete cascade,
  slug        text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  name        text not null,
  town_id     int  not null references public.towns (id),
  whatsapp    text not null check (whatsapp ~ '^\+92[0-9]{10}$'),
  address     text,
  verified    boolean not null default false,
  verified_at timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Listings
-- ---------------------------------------------------------------------------
create table public.listings (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.profiles (id),
  dealer_id         uuid references public.dealers (id),
  seller_type       public.seller_type not null default 'private',
  make_id           int  not null references public.makes (id),
  model_id          int  not null references public.models (id),
  variant           text,
  year              smallint not null check (year between 1950 and 2100),
  mileage_km        int check (mileage_km >= 0),
  engine_cc         int check (engine_cc between 50 and 10000),
  fuel              public.fuel_type not null,
  transmission      public.transmission_type not null,
  body_type         public.body_type not null,
  colour            text,
  drive             public.drive_type not null,
  price_pkr         bigint not null check (price_pkr > 0),
  negotiable        boolean not null default false,
  town_id           int  not null references public.towns (id),
  paperwork_status  text not null references public.paperwork_statuses (code),
  registration_area public.registration_area not null,
  chassis_no        text,
  description       text check (char_length(description) <= 4000),
  status            public.listing_status not null default 'pending',
  published_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  tsv               tsvector generated always as (
                      to_tsvector('simple', coalesce(variant, '') || ' ' || coalesce(description, ''))
                    ) stored
);

-- A chassis number may only be on one active ad at a time.
create unique index listings_active_chassis_uniq
  on public.listings (chassis_no)
  where chassis_no is not null and status in ('pending', 'live', 'hidden');

create index listings_search_idx on public.listings (status, make_id, model_id, year, price_pkr);
create index listings_town_idx   on public.listings (status, town_id);
create index listings_paper_idx  on public.listings (status, paperwork_status);
create index listings_owner_idx  on public.listings (owner_id);
create index listings_dealer_idx on public.listings (dealer_id);
create index listings_pub_idx    on public.listings (status, published_at desc);
create index listings_tsv_idx    on public.listings using gin (tsv);

create table public.listing_photos (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  position   smallint not null check (position between 0 and 11),
  path       text not null,
  thumb_path text not null,
  width      int,
  height     int,
  unique (listing_id, position)
);

-- ---------------------------------------------------------------------------
-- Trust & admin
-- ---------------------------------------------------------------------------
create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references public.listings (id) on delete cascade,
  reason      text not null check (reason in ('fake', 'stolen', 'wrong_status', 'wrong_price', 'sold', 'scam', 'other')),
  details     text check (char_length(details) <= 1000),
  reporter_id uuid references public.profiles (id),
  status      public.report_status not null default 'open',
  created_at  timestamptz not null default now(),
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz
);
create index reports_open_idx on public.reports (status, created_at);

create table public.flagged_chassis (
  chassis_no text primary key,
  note       text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.admin_log (
  id          bigserial primary key,
  admin_id    uuid references public.profiles (id),
  action      text not null,
  target_type text not null,
  target_id   text not null,
  payload     jsonb,
  at          timestamptz not null default now()
);
create index admin_log_at_idx on public.admin_log (at desc);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and not banned
  );
$$;

-- True for admins and for trusted server-side callers: the service_role key,
-- or a direct database session (migrations, seed, SQL editor) with no JWT.
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_admin()
      or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
                  'service_role') = 'service_role';
$$;

-- Listing visibility checks used inside policies on other tables. They run as
-- definer so they are not themselves filtered by the listings policies.
create or replace function public.listing_is_public(p_listing uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.listings where id = p_listing and status in ('live', 'sold'));
$$;

create or replace function public.listing_is_live(p_listing uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.listings where id = p_listing and status = 'live');
$$;

create or replace function public.owns_listing(p_listing uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.listings where id = p_listing and owner_id = auth.uid());
$$;

create or replace function public.is_banned()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select banned from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.normalize_chassis(raw text)
returns text
language sql immutable
as $$
  select nullif(upper(regexp_replace(coalesce(raw, ''), '[^A-Za-z0-9]', '', 'g')), '');
$$;

-- ---------------------------------------------------------------------------
-- New auth user -> profile row
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, phone)
  values (new.id, case when new.phone is null or new.phone = '' then null else '+' || ltrim(new.phone, '+') end)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Profiles: users may not change their own role or ban flag
-- ---------------------------------------------------------------------------
create or replace function public.profiles_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then
    -- The only self-service role change: user -> dealer once a dealer row exists.
    if not (old.role = 'user' and new.role = 'dealer'
            and exists (select 1 from public.dealers where owner_id = new.id)) then
      new.role := old.role;
    end if;
    new.banned := old.banned;
    new.phone  := old.phone;
  elsif public.is_admin() and (new.banned is distinct from old.banned or new.role is distinct from old.role) then
    insert into public.admin_log (admin_id, action, target_type, target_id, payload)
    values (auth.uid(),
            case when new.banned and not old.banned then 'ban_user'
                 when old.banned and not new.banned then 'unban_user'
                 else 'change_role' end,
            'profile', new.id::text,
            jsonb_build_object('role', new.role, 'banned', new.banned));
  end if;
  return new;
end;
$$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------------------
-- Dealers: only admins set the verified badge
-- ---------------------------------------------------------------------------
create or replace function public.dealers_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then
    if tg_op = 'INSERT' then
      new.verified := false;
      new.verified_at := null;
    else
      new.verified := old.verified;
      new.verified_at := old.verified_at;
    end if;
  else
    if new.verified and (tg_op = 'INSERT' or not old.verified) then
      new.verified_at := now();
    elsif not new.verified then
      new.verified_at := null;
    end if;
    if public.is_admin() then
      insert into public.admin_log (admin_id, action, target_type, target_id, payload)
      values (auth.uid(), lower(tg_op) || '_dealer', 'dealer', new.id::text,
              jsonb_build_object('verified', new.verified, 'name', new.name));
    end if;
  end if;
  return new;
end;
$$;

create trigger dealers_guard
  before insert or update on public.dealers
  for each row execute function public.dealers_guard();

-- A dealer account gives its owner the dealer role.
create or replace function public.dealers_set_role()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set role = 'dealer' where id = new.owner_id and role = 'user';
  return new;
end;
$$;

create trigger dealers_set_role
  after insert on public.dealers
  for each row execute function public.dealers_set_role();

-- ---------------------------------------------------------------------------
-- Listings: paperwork rules, chassis checks, moderation workflow
-- ---------------------------------------------------------------------------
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

    if not public.is_staff() then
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
  new.updated_at := now();
  return new;
end;
$$;

create trigger listings_guard
  before insert or update on public.listings
  for each row execute function public.listings_guard();

create or replace function public.admin_log_delete()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_admin() then
    insert into public.admin_log (admin_id, action, target_type, target_id, payload)
    values (auth.uid(), 'delete_' || tg_table_name, tg_table_name, old.id::text, to_jsonb(old) - 'tsv');
  end if;
  return old;
end;
$$;

create trigger listings_delete_log after delete on public.listings
  for each row execute function public.admin_log_delete();

create or replace function public.reports_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'open';
    new.reporter_id := auth.uid();
    new.resolved_by := null;
    new.resolved_at := null;
  elsif new.status is distinct from old.status then
    new.resolved_by := auth.uid();
    new.resolved_at := now();
    insert into public.admin_log (admin_id, action, target_type, target_id, payload)
    values (auth.uid(), 'report_' || new.status::text, 'report', new.id::text,
            jsonb_build_object('listing_id', new.listing_id));
  end if;
  return new;
end;
$$;

create trigger reports_guard
  before insert or update on public.reports
  for each row execute function public.reports_guard();

-- ---------------------------------------------------------------------------
-- Public read model: live/sold ads with names joined and chassis masked.
-- Runs with the view owner's rights on purpose, so the base table can stay
-- owner/admin-only while anonymous visitors still browse live ads.
-- ---------------------------------------------------------------------------
create view public.listings_public as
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
  coalesce(dl.whatsapp, pr.phone) as contact_phone,
  dl.name as dealer_name, dl.slug as dealer_slug, dl.verified as dealer_verified
from public.listings l
join public.makes mk on mk.id = l.make_id
join public.models md on md.id = l.model_id
join public.towns t on t.id = l.town_id
join public.districts d on d.id = t.district_id
join public.paperwork_statuses ps on ps.code = l.paperwork_status
join public.profiles pr on pr.id = l.owner_id
left join public.dealers dl on dl.id = l.dealer_id
where l.status in ('live', 'sold') and not pr.banned;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.districts          enable row level security;
alter table public.towns              enable row level security;
alter table public.makes              enable row level security;
alter table public.models             enable row level security;
alter table public.paperwork_statuses enable row level security;
alter table public.profiles           enable row level security;
alter table public.dealers            enable row level security;
alter table public.listings           enable row level security;
alter table public.listing_photos     enable row level security;
alter table public.reports            enable row level security;
alter table public.flagged_chassis    enable row level security;
alter table public.admin_log          enable row level security;

-- Reference data: readable by everyone, writable by admins.
create policy ref_read on public.districts          for select using (true);
create policy ref_read on public.towns              for select using (true);
create policy ref_read on public.makes              for select using (true);
create policy ref_read on public.models             for select using (true);
create policy ref_read on public.paperwork_statuses for select using (true);
create policy ref_admin on public.districts          for all using (public.is_admin()) with check (public.is_admin());
create policy ref_admin on public.towns              for all using (public.is_admin()) with check (public.is_admin());
create policy ref_admin on public.makes              for all using (public.is_admin()) with check (public.is_admin());
create policy ref_admin on public.models             for all using (public.is_admin()) with check (public.is_admin());
create policy ref_admin on public.paperwork_statuses for all using (public.is_admin()) with check (public.is_admin());

-- Profiles: own row, admins see all.
create policy profiles_self_read   on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_self_update on public.profiles for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- Dealers: public directory; owners manage their own.
create policy dealers_read   on public.dealers for select using (true);
create policy dealers_insert on public.dealers for insert
  with check ((owner_id = auth.uid() and not public.is_banned()) or public.is_admin());
create policy dealers_update on public.dealers for update
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

-- Listings: base table is owner/admin only; the public reads listings_public.
create policy listings_owner_read on public.listings for select
  using (owner_id = auth.uid() or public.is_admin());
create policy listings_insert on public.listings for insert
  with check ((owner_id = auth.uid() and not public.is_banned()) or public.is_admin());
create policy listings_update on public.listings for update
  using ((owner_id = auth.uid() and not public.is_banned()) or public.is_admin())
  with check ((owner_id = auth.uid() and not public.is_banned()) or public.is_admin());
create policy listings_admin_delete on public.listings for delete using (public.is_admin());

-- Photos follow their listing.
create policy photos_read on public.listing_photos for select using (
  public.listing_is_public(listing_id) or public.owns_listing(listing_id) or public.is_admin());
create policy photos_write on public.listing_photos for all
  using (public.owns_listing(listing_id) or public.is_admin())
  with check ((public.owns_listing(listing_id) and not public.is_banned()) or public.is_admin());

-- Reports: anyone may file one against a live ad; only admins read or resolve.
create policy reports_insert on public.reports for insert to anon, authenticated
  with check (public.listing_is_live(listing_id));
create policy reports_admin on public.reports for select using (public.is_admin());
create policy reports_admin_update on public.reports for update using (public.is_admin()) with check (public.is_admin());

create policy flagged_admin on public.flagged_chassis for all using (public.is_admin()) with check (public.is_admin());
create policy admin_log_read on public.admin_log for select using (public.is_admin());

grant select on public.listings_public to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage: public photo bucket, each user writes under their own folder.
-- Path convention: {user_id}/{listing_id}/{position}.webp and ..._t.webp
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy photos_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'listing-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and not public.is_banned());
create policy photos_delete on storage.objects for delete to authenticated using (
  bucket_id = 'listing-photos'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
