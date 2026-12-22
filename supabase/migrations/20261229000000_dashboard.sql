-- Dashboard counts and lead tracking.
-- A "lead" is a buyer tapping WhatsApp or Call on a live ad. Anyone may log one (no account needed);
-- only counts are ever read back: staff for the whole site, a dealer for their own ads.

create table public.lead_events (
  id         bigint generated always as identity primary key,
  listing_id uuid not null references public.listings (id) on delete cascade,
  kind       text not null check (kind in ('whatsapp', 'call')),
  created_at timestamptz not null default now()
);
create index lead_events_listing_idx on public.lead_events (listing_id, created_at);
create index lead_events_time_idx on public.lead_events (created_at);
alter table public.lead_events enable row level security;   -- no policies: only the functions below touch it

create or replace function public.log_lead(p_listing uuid, p_kind text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_kind not in ('whatsapp', 'call') then return; end if;
  -- Only live ads count, and a seller tapping their own ad is not a lead.
  insert into public.lead_events (listing_id, kind)
  select l.id, p_kind from public.listings l
   where l.id = p_listing and l.status = 'live' and l.owner_id is distinct from auth.uid();
end;
$$;
revoke all on function public.log_lead(uuid, text) from public;
grant execute on function public.log_lead(uuid, text) to anon, authenticated;

-- Site-wide numbers for the admin home. Revenue is for admins only (null for moderators).
create or replace function public.admin_dashboard()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_admin boolean := public.is_admin();
  v_now   timestamptz := now();
  v_out   jsonb;
begin
  if not public.is_moderator() then raise exception 'FORBIDDEN'; end if;
  select jsonb_build_object(
    'pending_ads',        (select count(*) from public.listings where status = 'pending' and fee_status <> 'unpaid'),
    'open_reports',       (select count(*) from public.reports where status = 'open'),
    'submitted_payments', case when v_admin then (select count(*) from public.orders where status = 'submitted') end,
    'open_requests',      (select count(*) from public.check_requests where status in ('paid', 'assigned')),
    'windows', (
      select jsonb_object_agg(d::text, jsonb_build_object(
        'new_users', (select count(*) from public.profiles where created_at >= v_now - make_interval(days => d)),
        'new_ads',   (select count(*) from public.listings where created_at >= v_now - make_interval(days => d)),
        'leads',     (select count(*) from public.lead_events where created_at >= v_now - make_interval(days => d)),
        'revenue',   case when v_admin then (select coalesce(sum(amount_pkr), 0) from public.orders
                                              where status = 'confirmed' and decided_at >= v_now - make_interval(days => d)) end
      )) from (values (7), (30)) as w(d)
    )
  ) into v_out;
  return v_out;
end;
$$;
revoke all on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_dashboard() to authenticated;

-- A dealer's own lead numbers (all of their ads, last 7 and 30 days).
create or replace function public.dealer_lead_stats(p_dealer uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (public.is_staff() or exists (select 1 from public.dealers where id = p_dealer and owner_id = auth.uid())) then
    raise exception 'FORBIDDEN';
  end if;
  return (
    select jsonb_build_object(
      'd7',  count(*) filter (where e.created_at >= now() - interval '7 days'),
      'd30', count(*) filter (where e.created_at >= now() - interval '30 days'),
      'whatsapp30', count(*) filter (where e.kind = 'whatsapp' and e.created_at >= now() - interval '30 days'),
      'call30',     count(*) filter (where e.kind = 'call' and e.created_at >= now() - interval '30 days'))
      from public.lead_events e
      join public.listings l on l.id = e.listing_id
     where l.dealer_id = p_dealer and e.created_at >= now() - interval '30 days'
  );
end;
$$;
revoke all on function public.dealer_lead_stats(uuid) from public, anon;
grant execute on function public.dealer_lead_stats(uuid) to authenticated;
