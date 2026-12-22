-- Promoted dealership profile: a dealer pays for 7 days at the top of the dealer directory and in the
-- home-page dealer strip. Premium dealers are promoted for as long as their plan runs. Needs a running plan.

alter table public.products drop constraint products_kind_check;
alter table public.products add constraint products_kind_check check (kind in ('plan', 'promotion', 'service', 'listing_fee', 'check', 'dealer_promo'));
insert into public.products (code, kind, name_en, name_ur, price_pkr, duration_days, sort) values
  ('promo_dealer', 'dealer_promo', 'Promoted dealership (7 days)', 'نمایاں ڈیلر (7 دن)', 2000, 7, 12)
on conflict (code) do nothing;

create table public.dealer_promotions (
  id        uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at   timestamptz not null check (ends_at >= starts_at),
  order_id  uuid unique references public.orders (id)
);
create index dealer_promotions_idx on public.dealer_promotions (dealer_id, ends_at desc);
alter table public.dealer_promotions enable row level security;
create policy dealer_promotions_read on public.dealer_promotions for select
  using (public.is_staff() or exists (select 1 from public.dealers d where d.id = dealer_id and d.owner_id = auth.uid()));

-- Dealers with a running plan, with whether they are promoted right now. Public: it drives the directory and the home strip.
-- Promoted = a paid promotion running, or a Premium plan running.
create or replace view public.dealer_directory as
select d.id, d.slug, d.name, d.town_id, d.verified, d.address,
       (exists (select 1 from public.dealer_promotions p where p.dealer_id = d.id and p.starts_at <= now() and now() < p.ends_at)
        or exists (select 1 from public.dealer_subscriptions s
                    where s.dealer_id = d.id and s.product_code = 'plan_premium' and s.starts_at <= now() and now() < s.ends_at)) as promoted
  from public.dealers d
 where exists (select 1 from public.active_dealers a where a.dealer_id = d.id);
grant select on public.dealer_directory to anon, authenticated;

create or replace function public.create_order(p_product text, p_listing uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_prod   public.products%rowtype;
  v_dealer uuid;
  v_id     uuid;
  v_amount int;
begin
  if v_user is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  select * into v_prod from public.products where code = p_product and active;
  if not found or v_prod.kind = 'check' then raise exception 'INVALID' using errcode = 'P0001'; end if;

  select id into v_dealer from public.dealers where owner_id = v_user;
  if v_prod.kind = 'plan' then
    if v_dealer is null then raise exception 'NO_DEALER' using errcode = 'P0001'; end if;
    p_listing := null;
  elsif v_prod.kind = 'dealer_promo' then
    -- Promotes the buyer's own dealer page, which needs a running plan.
    if v_dealer is null then raise exception 'NO_DEALER' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.active_dealers where dealer_id = v_dealer) then
      raise exception 'NO_PLAN' using errcode = 'P0001';
    end if;
    p_listing := null;
  elsif v_prod.kind = 'listing_fee' then
    -- The fee is set by the ad's price band, never by the browser.
    select public.ad_fee_for(price_pkr) into v_amount from public.listings
     where id = p_listing and owner_id = v_user and status = 'pending' and fee_status = 'unpaid';
    if v_amount is null then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  elsif not exists (select 1 from public.listings
                     where id = p_listing and owner_id = v_user and status in ('live', 'pending')) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_amount := coalesce(v_amount, v_prod.price_pkr);

  -- Tapping twice (or coming back later) reuses the open order for the same product and ad.
  select id into v_id from public.orders
   where user_id = v_user and product_code = p_product and listing_id is not distinct from p_listing
     and status = 'awaiting_payment' and expires_at > now()
   order by created_at desc limit 1;
  if v_id is not null then
    -- The ad's price may have changed since the order was made.
    update public.orders set amount_pkr = v_amount where id = v_id and amount_pkr <> v_amount;
    return v_id;
  end if;

  if (select count(*) from public.orders
       where user_id = v_user and status = 'awaiting_payment' and expires_at > now()) >= 5 then
    raise exception 'TOO_MANY_ORDERS' using errcode = 'P0001';
  end if;

  insert into public.orders (ref_code, user_id, product_code, dealer_id, listing_id, amount_pkr, expires_at)
  values (public.new_ref_code(), v_user, p_product, v_dealer, p_listing, v_amount,
          now() + make_interval(hours => public.order_expiry_hours()))
  returning id into v_id;
  return v_id;
end;
$$;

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
