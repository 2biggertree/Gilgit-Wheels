-- Dealer plans, orders and manual payments (JazzCash, Easypaisa, bank transfer).
-- Money rules live here: the app can only call the functions below, never
-- write to orders or subscriptions directly.

-- ---------------------------------------------------------------------------
-- Settings and products (prices are edited by admins)
-- ---------------------------------------------------------------------------
create table public.settings (
  key   text primary key,
  value jsonb not null
);

insert into public.settings (key, value) values
  ('free_ad_limit', '3'),
  ('order_expiry_hours', '48'),
  ('payment_accounts', '{
    "jazzcash":  {"title": "", "number": ""},
    "easypaisa": {"title": "", "number": ""},
    "bank":      {"bank": "", "title": "", "number": ""}
  }');

create table public.products (
  code          text primary key,
  kind          text not null check (kind in ('plan', 'promotion', 'service')),
  name_en       text not null,
  name_ur       text not null,
  price_pkr     int  not null check (price_pkr >= 0),
  duration_days int  not null check (duration_days > 0),
  listing_limit int  check (listing_limit > 0),
  sort          int  not null default 0,
  active        boolean not null default true
);

insert into public.products (code, kind, name_en, name_ur, price_pkr, duration_days, listing_limit, sort) values
  ('plan_basic',    'plan', 'Basic',    'بیسک',     2000, 30,  5, 1),
  ('plan_standard', 'plan', 'Standard', 'سٹینڈرڈ',  5000, 30, 15, 2),
  ('plan_premium',  'plan', 'Premium',  'پریمیم',   8000, 30, 30, 3);

-- ---------------------------------------------------------------------------
-- Orders and subscriptions
-- ---------------------------------------------------------------------------
create table public.orders (
  id           uuid primary key default gen_random_uuid(),
  ref_code     text not null unique,
  user_id      uuid not null references public.profiles (id),
  product_code text not null references public.products (code),
  dealer_id    uuid references public.dealers (id),
  amount_pkr   int  not null check (amount_pkr >= 0),
  status       text not null default 'awaiting_payment'
               check (status in ('awaiting_payment', 'submitted', 'confirmed', 'rejected', 'refunded')),
  method       text check (method in ('jazzcash', 'easypaisa', 'bank')),
  txn_id       text,
  proof_path   text,
  note         text,                       -- rejection reason or refund note
  expires_at   timestamptz not null,       -- unpaid (or rejected) orders lapse after this
  created_at   timestamptz not null default now(),
  submitted_at timestamptz,
  decided_at   timestamptz,
  decided_by   uuid references public.profiles (id)
);
create index orders_user_idx   on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (status, submitted_at);

create table public.dealer_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  dealer_id     uuid not null references public.dealers (id) on delete cascade,
  product_code  text not null references public.products (code),
  listing_limit int  not null,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null check (ends_at >= starts_at),
  order_id      uuid unique references public.orders (id)
);
create index dealer_subscriptions_idx on public.dealer_subscriptions (dealer_id, ends_at desc);

alter table public.settings             enable row level security;
alter table public.products             enable row level security;
alter table public.orders               enable row level security;
alter table public.dealer_subscriptions enable row level security;

create policy settings_read  on public.settings for select to authenticated using (true);
create policy settings_admin on public.settings for all using (public.is_admin()) with check (public.is_admin());

create policy products_read  on public.products for select using (active or public.is_admin());
create policy products_admin on public.products for all using (public.is_admin()) with check (public.is_admin());

-- Orders and subscriptions: read your own; every change goes through the functions below.
create policy orders_read on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy subscriptions_read on public.dealer_subscriptions for select using (
  public.is_admin() or exists (select 1 from public.dealers d where d.id = dealer_id and d.owner_id = auth.uid()));

-- Price and settings edits are audited.
create or replace function public.config_log()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_admin() then
    insert into public.admin_log (admin_id, action, target_type, target_id, payload)
    values (auth.uid(), tg_table_name || '_updated', tg_table_name,
            coalesce(to_jsonb(new) ->> 'key', to_jsonb(new) ->> 'code'),
            to_jsonb(new) - 'key' - 'code');
  end if;
  return new;
end;
$$;
create trigger settings_log after insert or update on public.settings for each row execute function public.config_log();
create trigger products_log after update on public.products for each row execute function public.config_log();

-- ---------------------------------------------------------------------------
-- Ad limits
-- ---------------------------------------------------------------------------
-- A dealer with a running plan gets the plan's limit; everyone else the free limit.
create or replace function public.owner_ad_limit(p_owner uuid)
returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select max(s.listing_limit)
       from public.dealer_subscriptions s
       join public.dealers d on d.id = s.dealer_id
      where d.owner_id = p_owner and s.starts_at <= now() and now() < s.ends_at),
    (select (value #>> '{}')::int from public.settings where key = 'free_ad_limit'),
    3);
$$;
grant execute on function public.owner_ad_limit(uuid) to anon, authenticated;

-- Posting more active (pending or live) ads than the limit is refused.
create or replace function public.listings_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_staff() then
    return new;
  end if;
  if (select count(*) from public.listings
       where owner_id = new.owner_id and status in ('pending', 'live')) >= public.owner_ad_limit(new.owner_id) then
    raise exception 'AD_LIMIT' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger listings_limit before insert on public.listings
  for each row execute function public.listings_limit();

create index if not exists listings_owner_status_idx on public.listings (owner_id, status);

-- Dealers whose plan is running (public: decides whether the dealer page shows).
create or replace view public.active_dealers as
select dealer_id, max(ends_at) as ends_at
from public.dealer_subscriptions
where starts_at <= now() and now() < ends_at
group by dealer_id;
grant select on public.active_dealers to anon, authenticated;

-- Public ads: an owner's newest live ads up to their limit. Older ones drop
-- out of public view while the limit is exceeded (a lapsed plan) and come back
-- on renewal; nothing is deleted or changed. Dealer pages need a running plan.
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
  dl.verified as dealer_verified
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
  and (l.status = 'sold' or (
        select count(*) from public.listings n
        where n.owner_id = l.owner_id and n.status = 'live'
          and (n.published_at, n.id) > (l.published_at, l.id)
      ) < public.owner_ad_limit(l.owner_id));

-- The signed-in owner's live ads that are currently out of public view.
create or replace view public.my_hidden_ads as
select l.id as listing_id
from public.listings l
where l.owner_id = auth.uid() and l.status = 'live' and (
        select count(*) from public.listings n
        where n.owner_id = l.owner_id and n.status = 'live'
          and (n.published_at, n.id) > (l.published_at, l.id)
      ) >= public.owner_ad_limit(l.owner_id);
grant select on public.my_hidden_ads to authenticated;

-- ---------------------------------------------------------------------------
-- Orders: the only way money moves
-- ---------------------------------------------------------------------------
create or replace function public.new_ref_code()
returns text
language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := 'GW' || (select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
                     from generate_series(1, 4));
    exit when not exists (select 1 from public.orders where ref_code = code);
  end loop;
  return code;
end;
$$;

create or replace function public.order_expiry_hours()
returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce((select (value #>> '{}')::int from public.settings where key = 'order_expiry_hours'), 48);
$$;

-- Start an order for a product. The price always comes from the products table.
create or replace function public.create_order(p_product text)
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
  if v_prod.kind = 'plan' and v_dealer is null then
    raise exception 'NO_DEALER' using errcode = 'P0001';
  end if;

  -- Tapping twice (or coming back later) reuses the open order for the same product.
  select id into v_id from public.orders
   where user_id = v_user and product_code = p_product and status = 'awaiting_payment' and expires_at > now()
   order by created_at desc limit 1;
  if v_id is not null then return v_id; end if;

  if (select count(*) from public.orders
       where user_id = v_user and status = 'awaiting_payment' and expires_at > now()) >= 5 then
    raise exception 'TOO_MANY_ORDERS' using errcode = 'P0001';
  end if;

  insert into public.orders (ref_code, user_id, product_code, dealer_id, amount_pkr, expires_at)
  values (public.new_ref_code(), v_user, p_product, v_dealer, v_prod.price_pkr,
          now() + make_interval(hours => public.order_expiry_hours()))
  returning id into v_id;
  return v_id;
end;
$$;

-- The buyer says they have paid: transaction id and an optional screenshot.
create or replace function public.submit_payment(p_order uuid, p_method text, p_txn text, p_proof text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.orders%rowtype;
  prefix text := auth.uid()::text || '/' || p_order::text || '/';
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = p_order and user_id = auth.uid() for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if o.status not in ('awaiting_payment', 'rejected') then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  if o.expires_at <= now() then raise exception 'ORDER_EXPIRED' using errcode = 'P0001'; end if;
  if p_method not in ('jazzcash', 'easypaisa', 'bank')
     or char_length(btrim(coalesce(p_txn, ''))) not between 4 and 40
     or (p_proof is not null and left(p_proof, length(prefix)) <> prefix) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  update public.orders
     set status = 'submitted', method = p_method, txn_id = btrim(p_txn), proof_path = p_proof,
         note = null, submitted_at = now()
   where id = p_order;
end;
$$;

-- Admin: payment received. Starts or extends the dealer's plan.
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
  end if;

  update public.orders set status = 'confirmed', decided_at = now(), decided_by = auth.uid(), note = null where id = o.id;
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'order_confirmed', 'order', o.id::text,
          jsonb_build_object('ref', o.ref_code, 'product', o.product_code, 'amount', o.amount_pkr));
end;
$$;

-- Admin: payment not found or wrong. The buyer can send details again until the order lapses.
create or replace function public.reject_order(p_order uuid, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare o public.orders%rowtype;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'submitted' then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  update public.orders
     set status = 'rejected', note = left(btrim(coalesce(p_reason, '')), 300), decided_at = now(), decided_by = auth.uid(),
         expires_at = now() + make_interval(hours => public.order_expiry_hours())
   where id = o.id;
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'order_rejected', 'order', o.id::text, jsonb_build_object('ref', o.ref_code, 'reason', p_reason));
end;
$$;

-- Admin: money returned. The plan it bought ends now.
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
  update public.orders
     set status = 'refunded', note = left(btrim(coalesce(p_note, '')), 300), decided_at = now(), decided_by = auth.uid()
   where id = o.id;
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'order_refunded', 'order', o.id::text, jsonb_build_object('ref', o.ref_code, 'note', p_note));
end;
$$;

revoke execute on function public.create_order(text), public.submit_payment(uuid, text, text, text),
  public.confirm_order(uuid), public.reject_order(uuid, text), public.refund_order(uuid, text) from public, anon;
grant execute on function public.create_order(text), public.submit_payment(uuid, text, text, text),
  public.confirm_order(uuid), public.reject_order(uuid, text), public.refund_order(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for payment screenshots
-- Path convention: {user_id}/{order_id}/proof.webp
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy proofs_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'payment-proofs'
  and (storage.foldername(name))[1] = auth.uid()::text
  and not public.is_banned());
create policy proofs_read on storage.objects for select to authenticated using (
  bucket_id = 'payment-proofs'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
