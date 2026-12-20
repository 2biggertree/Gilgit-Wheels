-- Inspection (Rs 3,000) and paperwork-check (Rs 1,500) requests on someone else's ad: the buyer asks and pays
-- through the normal payment flow; once an admin confirms the payment the request joins a staff queue
-- (admins and moderators) that assigns a partner, records the result with files, and closes it. Results are
-- visible only to the requester and staff.

alter table public.products drop constraint products_kind_check;
alter table public.products add constraint products_kind_check check (kind in ('plan', 'promotion', 'service', 'listing_fee', 'check'));
insert into public.products (code, kind, name_en, name_ur, price_pkr, duration_days, sort) values
  ('check_inspection', 'check', 'Inspection', 'معائنہ', 3000, 1, 30),
  ('check_paperwork',  'check', 'Paperwork check', 'کاغذات کی جانچ', 1500, 1, 31);

create table public.check_requests (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null unique references public.orders (id),
  user_id        uuid not null references public.profiles (id),
  listing_id     uuid not null references public.listings (id),
  kind           text not null check (kind in ('inspection', 'paperwork')),
  preferred_date date not null,
  contact_time   text not null check (contact_time in ('morning', 'afternoon', 'evening')),
  note           text check (note is null or char_length(note) <= 300),
  status         text not null default 'awaiting_payment'
                 check (status in ('awaiting_payment', 'paid', 'assigned', 'done', 'cancelled')),
  partner        text check (partner is null or char_length(partner) between 1 and 80),
  scheduled_on   date,
  result_text    text check (result_text is null or char_length(result_text) between 1 and 4000),
  result_files   text[] not null default '{}',
  created_at     timestamptz not null default now(),
  paid_at        timestamptz,
  assigned_at    timestamptz,
  closed_at      timestamptz,
  closed_by      uuid references public.profiles (id)
);
create index check_requests_queue_idx on public.check_requests (status, created_at);
create index check_requests_user_idx  on public.check_requests (user_id, created_at desc);
alter table public.check_requests enable row level security;
create policy check_requests_read on public.check_requests for select using (user_id = auth.uid() or public.is_moderator());

-- The buyer asks for a check on a live ad that is not their own. The price comes from the products table.
create or replace function public.request_check(p_listing uuid, p_kind text, p_date date, p_time text, p_note text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_prod  public.products%rowtype;
  v_order uuid;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_user is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  if p_kind not in ('inspection', 'paperwork') or p_time not in ('morning', 'afternoon', 'evening')
     or p_date is null or p_date < current_date or p_date > current_date + 30
     or (v_note is not null and char_length(v_note) > 300) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.listings_public where id = p_listing and status = 'live') then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.listings where id = p_listing and owner_id = v_user) then
    raise exception 'OWN_AD' using errcode = 'P0001';
  end if;
  select * into v_prod from public.products where code = 'check_' || p_kind and active;
  if not found then raise exception 'INVALID' using errcode = 'P0001'; end if;

  -- Asking again for the same car and service reuses the open request.
  select c.order_id into v_order
    from public.check_requests c join public.orders o on o.id = c.order_id
   where c.user_id = v_user and c.listing_id = p_listing and c.kind = p_kind
     and c.status = 'awaiting_payment' and o.status = 'awaiting_payment' and o.expires_at > now()
   order by c.created_at desc limit 1;
  if v_order is not null then
    update public.check_requests set preferred_date = p_date, contact_time = p_time, note = v_note where order_id = v_order;
    return v_order;
  end if;

  if (select count(*) from public.orders where user_id = v_user and status = 'awaiting_payment' and expires_at > now()) >= 5 then
    raise exception 'TOO_MANY_ORDERS' using errcode = 'P0001';
  end if;
  insert into public.orders (ref_code, user_id, product_code, listing_id, amount_pkr, expires_at)
  values (public.new_ref_code(), v_user, v_prod.code, p_listing, v_prod.price_pkr,
          now() + make_interval(hours => public.order_expiry_hours()))
  returning id into v_order;
  insert into public.check_requests (order_id, user_id, listing_id, kind, preferred_date, contact_time, note)
  values (v_order, v_user, p_listing, p_kind, p_date, p_time, v_note);
  return v_order;
end;
$$;
revoke execute on function public.request_check(uuid, text, date, text, text) from public, anon;
grant execute on function public.request_check(uuid, text, date, text, text) to authenticated;

-- Staff: give a paid request to a partner (or to themselves for a paperwork check) and set the date.
create or replace function public.assign_check(p_id uuid, p_partner text, p_date date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare r public.check_requests%rowtype;
begin
  if not public.is_moderator() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  p_partner := btrim(coalesce(p_partner, ''));
  if char_length(p_partner) not between 1 and 80 then raise exception 'INVALID' using errcode = 'P0001'; end if;
  update public.check_requests
     set status = 'assigned', partner = p_partner, scheduled_on = p_date, assigned_at = coalesce(assigned_at, now())
   where id = p_id and status in ('paid', 'assigned')
  returning * into r;
  if not found then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  perform public.notify(r.user_id, 'check_assigned',
    jsonb_build_object('listing_id', r.listing_id, 'title', public.listing_title(r.listing_id), 'kind', r.kind,
                       'partner', r.partner, 'date', r.scheduled_on));
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'check_assigned', 'check_request', p_id::text, jsonb_build_object('partner', p_partner, 'date', p_date));
end;
$$;
revoke execute on function public.assign_check(uuid, text, date) from public, anon;
grant execute on function public.assign_check(uuid, text, date) to authenticated;

-- Staff: record the result (text plus photos or a PDF already uploaded to check-results/<request id>/) and close.
create or replace function public.close_check(p_id uuid, p_text text, p_files text[] default '{}')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.check_requests%rowtype;
  f text;
begin
  if not public.is_moderator() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  p_text := btrim(coalesce(p_text, ''));
  p_files := coalesce(p_files, '{}');
  if char_length(p_text) not between 1 and 4000 or cardinality(p_files) > 10 then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  foreach f in array p_files loop
    if left(f, 37) <> p_id::text || '/' then raise exception 'INVALID' using errcode = 'P0001'; end if;
  end loop;
  update public.check_requests
     set status = 'done', result_text = p_text, result_files = p_files, closed_at = now(), closed_by = auth.uid()
   where id = p_id and status in ('paid', 'assigned')
  returning * into r;
  if not found then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  perform public.notify(r.user_id, 'check_done',
    jsonb_build_object('listing_id', r.listing_id, 'title', public.listing_title(r.listing_id), 'kind', r.kind), r.id::text);
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'check_closed', 'check_request', p_id::text, jsonb_build_object('files', cardinality(p_files)));
end;
$$;
revoke execute on function public.close_check(uuid, text, text[]) from public, anon;
grant execute on function public.close_check(uuid, text, text[]) to authenticated;

-- Result files: private; staff upload, the requester and staff read.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('check-results', 'check-results', false, 10485760, array['image/webp', 'image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;
create policy check_results_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'check-results' and public.is_moderator());
create policy check_results_read on storage.objects for select to authenticated using (
  bucket_id = 'check-results' and (
    public.is_moderator()
    or exists (select 1 from public.check_requests c
                where c.id::text = (storage.foldername(name))[1] and c.user_id = auth.uid())));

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
