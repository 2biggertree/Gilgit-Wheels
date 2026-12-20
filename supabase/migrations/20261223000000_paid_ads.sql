-- Every new ad pays a fee by its price band (below 10 lac Rs 500, 10-20 lac Rs 650, 20-40 lac Rs 800,
-- 40 lac and up Rs 999). The ad waits, unpaid, outside the review queue; once an admin confirms the
-- payment it enters review (a verified dealer's ad goes live). Staff and dealers on a running plan pay
-- nothing; every ad that exists today stays free.
alter table public.listings
  add column fee_status   text not null default 'exempt' check (fee_status in ('unpaid', 'paid', 'exempt')),
  add column fee_paid_pkr int;
alter table public.listings alter column fee_status set default 'unpaid';
create index listings_fee_idx on public.listings (status, fee_status);

alter table public.products drop constraint products_kind_check;
alter table public.products add constraint products_kind_check check (kind in ('plan', 'promotion', 'service', 'listing_fee'));
insert into public.products (code, kind, name_en, name_ur, price_pkr, duration_days, sort)
values ('ad_fee', 'listing_fee', 'Ad fee', 'اشتہار کی فیس', 500, 60, 20);

-- Fee bands, cheapest first: an ad pays the first band whose "below" it is under; the last band has none.
insert into public.settings (key, value) values
  ('ad_fee_tiers', '[{"below": 1000000, "fee": 500}, {"below": 2000000, "fee": 650}, {"below": 4000000, "fee": 800}, {"fee": 999}]');

create or replace function public.ad_fee_for(p_price bigint)
returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select (e.value ->> 'fee')::int
       from public.settings s, jsonb_array_elements(s.value) with ordinality as e(value, n)
      where s.key = 'ad_fee_tiers' and (e.value ->> 'below' is null or p_price < (e.value ->> 'below')::int)
      order by e.n limit 1),
    500);
$$;
grant execute on function public.ad_fee_for(bigint) to anon, authenticated;

-- No fee for staff or for a dealer whose plan is running.
create or replace function public.ad_fee_waived(p_owner uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = p_owner and role in ('admin', 'moderator'))
      or exists (select 1 from public.dealer_subscriptions s join public.dealers d on d.id = s.dealer_id
                  where d.owner_id = p_owner and s.starts_at <= now() and now() < s.ends_at);
$$;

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
    -- Every new ad pays a fee, except staff and dealers on a running plan. Nothing goes live unpaid.
    new.fee_paid_pkr := null;
    new.fee_status := case when public.is_staff() or public.ad_fee_waived(new.owner_id) then 'exempt' else 'unpaid' end;
    if not public.is_staff() then
      -- Verified dealers publish straight away; everyone else waits for approval.
      new.status := case when new.fee_status = 'exempt' and coalesce(v_dealer.verified, false) then 'live' else 'pending' end::public.listing_status;
    end if;
  else
    new.owner_id    := old.owner_id;
    new.dealer_id   := old.dealer_id;
    new.seller_type := old.seller_type;
    new.created_at  := old.created_at;
    if not public.is_staff() then
      -- Sellers cannot touch the fee state, and cannot raise the price into a dearer fee band after paying.
      new.fee_status   := old.fee_status;
      new.fee_paid_pkr := old.fee_paid_pkr;
      if old.fee_status = 'paid' and public.ad_fee_for(new.price_pkr) > coalesce(old.fee_paid_pkr, 0) then
        raise exception 'FEE_TIER' using errcode = 'P0001';
      end if;
    end if;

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
      -- Fixing a rejected ad resubmits it.
      if old.status = 'rejected' and new.status = old.status then
        new.status := case when coalesce(v_dealer.verified, false) then 'live' else 'pending' end::public.listing_status;
      end if;
      -- Editing a live ad sends it back to review unless the dealer is verified.
      if new.status = old.status and old.status = 'live' and not coalesce(v_dealer.verified, false) then
        new.status := 'pending';
      end if;
    elsif public.is_moderator() and new.status is distinct from old.status then
      insert into public.admin_log (admin_id, action, target_type, target_id, payload)
      values (auth.uid(), 'listing_' || new.status::text, 'listing', new.id::text,
              jsonb_build_object('from', old.status, 'to', new.status, 'code', new.rejection_code, 'note', new.rejection_note));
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
  if new.status <> 'rejected' then
    new.rejection_code := null;
    new.rejection_note := null;
  end if;
  if new.status = 'live' and new.fee_status = 'unpaid' then
    raise exception 'FEE_UNPAID' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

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
  if not found then raise exception 'INVALID' using errcode = 'P0001'; end if;

  select id into v_dealer from public.dealers where owner_id = v_user;
  if v_prod.kind = 'plan' then
    if v_dealer is null then raise exception 'NO_DEALER' using errcode = 'P0001'; end if;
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

  elsif p.kind = 'listing_fee' then
    if o.listing_id is null then raise exception 'INVALID' using errcode = 'P0001'; end if;
    -- The ad enters the review queue (a verified dealer's ad goes straight live).
    update public.listings l
       set fee_status = 'paid', fee_paid_pkr = o.amount_pkr,
           status = case when l.status = 'pending' and exists (select 1 from public.dealers d where d.id = l.dealer_id and d.verified)
                         then 'live'::public.listing_status else l.status end
     where l.id = o.listing_id and l.fee_status = 'unpaid';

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
  update public.service_requests set status = 'cancelled' where order_id = o.id and status = 'queued';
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
