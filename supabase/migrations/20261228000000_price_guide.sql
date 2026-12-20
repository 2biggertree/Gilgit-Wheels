-- Price guide: for a model and year (the ads within one year either side), the middle half of prices of
-- live and sold ads from the last 180 days, split into NCP and not-NCP. A group is stored only with at least
-- 5 ads, so no small sample is ever shown. Rebuilt every night.

create table public.price_guide (
  model_id   int     not null references public.models (id) on delete cascade,
  year       int     not null,
  ncp        boolean not null,
  low        bigint  not null,   -- 25th percentile
  median     bigint  not null,
  high       bigint  not null,   -- 75th percentile
  n          int     not null check (n >= 5),
  updated_at timestamptz not null default now(),
  primary key (model_id, year, ncp)
);
alter table public.price_guide enable row level security;
create policy price_guide_read on public.price_guide for select using (true);

create or replace function public.refresh_price_guide()
returns int
language plpgsql security definer set search_path = ''
as $$
declare v_rows int;
begin
  delete from public.price_guide where true;
  with ads as (
    select l.model_id, l.year, ps.is_ncp as ncp, l.price_pkr
      from public.listings l
      join public.paperwork_statuses ps on ps.code = l.paperwork_status
      join public.profiles p on p.id = l.owner_id
     where l.status in ('live', 'sold') and not p.banned
       and coalesce(l.published_at, l.created_at) >= now() - interval '180 days'
  ),
  targets as (
    select distinct a.model_id, y.y
      from ads a, lateral generate_series(a.year - 1, a.year + 1) as y(y)
  )
  insert into public.price_guide (model_id, year, ncp, low, median, high, n)
  select t.model_id, t.y, a.ncp,
         round(percentile_cont(0.25) within group (order by a.price_pkr))::bigint,
         round(percentile_cont(0.5)  within group (order by a.price_pkr))::bigint,
         round(percentile_cont(0.75) within group (order by a.price_pkr))::bigint,
         count(*)::int
    from targets t
    join ads a on a.model_id = t.model_id and a.year between t.y - 1 and t.y + 1
   group by t.model_id, t.y, a.ncp
  having count(*) >= 5;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke all on function public.refresh_price_guide() from public, anon, authenticated;

select public.refresh_price_guide();

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('refresh-price-guide', '30 21 * * *', 'select public.refresh_price_guide()');  -- 02:30 in Pakistan
  end if;
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;
