-- Acceptance-check fixes: a chassis number on every new ad, three open reports hide an ad until an
-- admin reviews it, and sellers see views, contact taps and favourites per ad.

-- ------------------------------------------------------------ chassis number

-- New ads need one; an ad that has one cannot drop it. Ads posted before this stay as they are.
create or replace function public.listings_require_chassis()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if public.normalize_chassis(new.chassis_no) is null
     and (tg_op = 'INSERT' or old.chassis_no is not null) then
    raise exception 'CHASSIS_REQUIRED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger listings_require_chassis
  before insert or update of chassis_no on public.listings
  for each row execute function public.listings_require_chassis();

-- ------------------------------------------------------------ report auto-hide

alter table public.listings add column reports_hidden_at timestamptz;

-- Only the functions below (and staff) set the marker. Named to run after listings_guard.
create or replace function public.listings_report_mark()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(current_setting('gw.renewing', true), '') <> '1' then
    new.reports_hidden_at := old.reports_hidden_at;
  end if;
  -- Once the ad leaves "hidden" the marker has no meaning.
  if new.status <> 'hidden' then
    new.reports_hidden_at := null;
  end if;
  return new;
end;
$$;

create trigger zz_listings_report_mark
  before update on public.listings
  for each row execute function public.listings_report_mark();

create or replace function public.reports_autohide()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Three different people, so one visitor coming back on three days cannot hide an ad alone.
  if (select count(distinct coalesce(r.reporter_id::text, r.ip_hash, r.id::text))
        from public.reports r where r.listing_id = new.listing_id and r.status = 'open') < 3 then
    return null;
  end if;
  perform set_config('gw.renewing', '1', true);
  update public.listings set status = 'hidden', reports_hidden_at = now()
   where id = new.listing_id and status = 'live';
  if found then
    insert into public.admin_log (admin_id, action, target_type, target_id, payload)
    values (null, 'listing_auto_hidden', 'listing', new.listing_id::text, jsonb_build_object('open_reports', 3));
  end if;
  perform set_config('gw.renewing', '0', true);
  return null;
end;
$$;

create trigger reports_autohide
  after insert on public.reports
  for each row execute function public.reports_autohide();

-- When staff have dismissed every report, an automatically hidden ad comes back.
create or replace function public.reports_autorestore()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_since timestamptz;
begin
  select reports_hidden_at into v_since from public.listings where id = new.listing_id and status = 'hidden';
  if v_since is null
     or exists (select 1 from public.reports where listing_id = new.listing_id and status = 'open')
     or exists (select 1 from public.reports
                 where listing_id = new.listing_id and status = 'actioned' and resolved_at >= v_since) then
    return null;
  end if;
  perform set_config('gw.renewing', '1', true);
  update public.listings set status = 'live' where id = new.listing_id;
  perform set_config('gw.renewing', '0', true);
  return null;
end;
$$;

create trigger reports_autorestore
  after update of status on public.reports
  for each row when (new.status = 'dismissed') execute function public.reports_autorestore();

-- ------------------------------------------------------------ seller stats

-- One counter per ad per day; no record of who looked.
create table public.listing_views (
  listing_id uuid not null references public.listings (id) on delete cascade,
  day        date not null default current_date,
  n          int  not null default 1,
  primary key (listing_id, day)
);
alter table public.listing_views enable row level security;   -- no policies: only the functions below touch it

create or replace function public.log_view(p_listing uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.listing_views as v (listing_id)
  select l.id from public.listings l
   where l.id = p_listing and l.status = 'live' and l.owner_id is distinct from auth.uid()
  on conflict (listing_id, day) do update set n = v.n + 1;
end;
$$;
revoke all on function public.log_view(uuid) from public;
grant execute on function public.log_view(uuid) to anon, authenticated;

-- The signed-in seller's own ads: last 7 and 30 days.
create or replace function public.my_ad_stats()
returns table (listing_id uuid, views7 int, views30 int, whatsapp7 int, whatsapp30 int,
               call7 int, call30 int, fav7 int, fav30 int)
language sql stable security definer set search_path = ''
as $$
  select l.id,
         coalesce(v.d7, 0), coalesce(v.d30, 0),
         coalesce(e.w7, 0), coalesce(e.w30, 0), coalesce(e.c7, 0), coalesce(e.c30, 0),
         coalesce(f.d7, 0), coalesce(f.d30, 0)
    from public.listings l
    left join lateral (
      select sum(n) filter (where day > current_date - 7)::int d7, sum(n)::int d30
        from public.listing_views where listing_id = l.id and day > current_date - 30) v on true
    left join lateral (
      select count(*) filter (where kind = 'whatsapp' and created_at >= now() - interval '7 days')::int w7,
             count(*) filter (where kind = 'whatsapp')::int w30,
             count(*) filter (where kind = 'call' and created_at >= now() - interval '7 days')::int c7,
             count(*) filter (where kind = 'call')::int c30
        from public.lead_events where listing_id = l.id and created_at >= now() - interval '30 days') e on true
    left join lateral (
      select count(*) filter (where created_at >= now() - interval '7 days')::int d7, count(*)::int d30
        from public.favourites where listing_id = l.id and created_at >= now() - interval '30 days') f on true
   where l.owner_id = auth.uid() and l.status <> 'deleted';
$$;
revoke all on function public.my_ad_stats() from public, anon;
grant execute on function public.my_ad_stats() to authenticated;
