-- Saved-search alerts: an hourly job finds ads that went live after the last alert and matches them
-- against each saved search; a match writes one bell notification per search ("3 new on <name>").
-- Matching happens here, in the database, against the same view the search page reads (listings_public),
-- so it needs no secret keys and no server job. SMS plugs in later.

alter table public.saved_searches add column last_alerted_at timestamptz not null default now();

-- One URL parameter of a saved query ("make=toyota&priceMax=30"): first value, '+' and %20 read as spaces, or null.
create or replace function public.search_param(p_query text, p_key text)
returns text
language sql immutable set search_path = ''
as $$
  select nullif(btrim(replace(replace(replace(split_part(kv, '=', 2), '%2B', '+'), '%20', ' '), '+', ' ')), '')
    from unnest(string_to_array(coalesce(p_query, ''), '&')) as kv
   where split_part(kv, '=', 1) = p_key
   limit 1;
$$;

-- The live, public ads that match a saved query and were published after p_since. The filters mirror
-- lib/search.ts (parseFilters) and searchListings; ads of p_owner (the searcher) are left out.
create or replace function public.saved_search_matches(p_query text, p_since timestamptz, p_owner uuid)
returns table (id uuid, published_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with raw as (
    select
      lower(public.search_param(p_query, 'make'))         as make,
      lower(public.search_param(p_query, 'model'))        as model,
      lower(public.search_param(p_query, 'town'))         as town,
      lower(public.search_param(p_query, 'district'))     as district,
      lower(public.search_param(p_query, 'body'))         as body,
      lower(public.search_param(p_query, 'fuel'))         as fuel,
      lower(public.search_param(p_query, 'transmission')) as transmission,
      lower(public.search_param(p_query, 'paperwork'))    as paperwork,
      public.search_param(p_query, 'type')                as kind,
      public.search_param(p_query, 'seller')              as seller,
      public.search_param(p_query, 'yearMin')             as ymin,
      public.search_param(p_query, 'yearMax')             as ymax,
      public.search_param(p_query, 'priceMin')            as pmin,
      public.search_param(p_query, 'priceMax')            as pmax,
      btrim(regexp_replace(regexp_replace(left(coalesce(public.search_param(p_query, 'q'), ''), 60), '[,()%*\\:"'']', ' ', 'g'), '\s+', ' ', 'g')) as q
  ),
  f as (
    select
      case when make ~ '^[a-z0-9_-]{1,60}$' then make end as make,
      case when model ~ '^[a-z0-9_-]{1,60}$' then model end as model,
      case when town ~ '^[a-z0-9_-]{1,60}$' then town end as town,
      case when district ~ '^[a-z0-9_-]{1,60}$' then district end as district,
      case when body ~ '^[a-z0-9_]{1,30}$' then body end as body,
      case when fuel ~ '^[a-z0-9_]{1,30}$' then fuel end as fuel,
      case when transmission ~ '^[a-z0-9_]{1,30}$' then transmission end as transmission,
      case when paperwork ~ '^[a-z0-9_-]{1,60}$' then paperwork end as paperwork,
      case when kind in ('car', 'bike') then kind end as kind,
      case when seller in ('dealer', 'private') then seller end as seller,
      case when ymin ~ '^[0-9]{1,9}$' and ymin::bigint between 1960 and 2100 then ymin::int end as ymin,
      case when ymax ~ '^[0-9]{1,9}$' and ymax::bigint between 1960 and 2100 then ymax::int end as ymax,
      case when pmin ~ '^[0-9]{1,9}$' and pmin::bigint between 0 and 100000 then pmin::int end as pmin,
      case when pmax ~ '^[0-9]{1,9}$' and pmax::bigint between 0 and 100000 then pmax::int end as pmax,
      nullif(q, '') as q
    from raw
  ),
  r as (  -- a reversed range is swapped, as on the search page
    select make, model, town, district, body, fuel, transmission, paperwork, kind, seller, q,
           case when ymin is not null and ymax is not null then least(ymin, ymax) else ymin end as ymin,
           case when ymin is not null and ymax is not null then greatest(ymin, ymax) else ymax end as ymax,
           case when pmin is not null and pmax is not null then least(pmin, pmax) else pmin end as pmin,
           case when pmin is not null and pmax is not null then greatest(pmin, pmax) else pmax end as pmax
      from f
  )
  select l.id, l.published_at
    from public.listings_public l
    join public.listings o on o.id = l.id
    cross join r
   where l.status = 'live'
     and l.published_at > p_since and l.published_at <= now()
     and (p_owner is null or o.owner_id <> p_owner)
     and (r.q is null or l.make_name ilike '%' || r.q || '%' or l.model_name ilike '%' || r.q || '%' or l.variant ilike '%' || r.q || '%')
     and (r.kind is null or (r.kind = 'bike' and l.body_type = 'bike') or (r.kind = 'car' and l.body_type <> 'bike'))
     and (r.make is null or l.make_slug = r.make)
     and (r.model is null or l.model_slug = r.model)
     and (r.ymin is null or l.year >= r.ymin)
     and (r.ymax is null or l.year <= r.ymax)
     and (r.pmin is null or l.price_pkr >= r.pmin::bigint * 100000)
     and (r.pmax is null or l.price_pkr <= r.pmax::bigint * 100000)
     and (r.town is not null or r.district is null or l.district_slug = r.district)
     and (r.town is null or l.town_slug = r.town)
     and (r.body is null or l.body_type::text = r.body)
     and (r.fuel is null or l.fuel::text = r.fuel)
     and (r.transmission is null or l.transmission::text = r.transmission)
     and (r.paperwork is null or l.paperwork_status = r.paperwork)
     and (r.seller is null or l.seller_type::text = r.seller);
$$;
revoke all on function public.saved_search_matches(text, timestamptz, uuid) from public, anon, authenticated;

-- The hourly job: one bell notification per saved search that has new matches since its last alert.
create or replace function public.alert_saved_searches()
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  s record;
  v_count int;
  v_first uuid;
  v_alerts int := 0;
begin
  for s in
    select ss.* from public.saved_searches ss
      join public.profiles p on p.id = ss.user_id
     where not p.banned
  loop
    select count(*)::int, (array_agg(m.id order by m.published_at desc))[1]
      into v_count, v_first
      from public.saved_search_matches(s.query, s.last_alerted_at, s.user_id) m;
    if v_count > 0 then
      perform public.notify(s.user_id, 'search_alert',
        jsonb_build_object('search_id', s.id, 'name', s.name, 'query', s.query, 'count', v_count, 'listing_id', v_first));
      v_alerts := v_alerts + 1;
    end if;
    update public.saved_searches set last_alerted_at = now() where id = s.id and last_alerted_at < now();
  end loop;
  return v_alerts;
end;
$$;
revoke all on function public.alert_saved_searches() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('alert-saved-searches', '37 * * * *', 'select public.alert_saved_searches()');
  end if;
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;
