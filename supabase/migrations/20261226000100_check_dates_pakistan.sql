-- Dates in a check request are Pakistan dates (UTC+5), not UTC: a buyer after 7 pm UTC is already on the next day.
create or replace function public.request_check(p_listing uuid, p_kind text, p_date date, p_time text, p_note text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_prod  public.products%rowtype;
  v_order uuid;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
  v_today date := (now() at time zone 'Asia/Karachi')::date;
begin
  if v_user is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if public.is_banned() then raise exception 'BANNED' using errcode = 'P0001'; end if;
  if p_kind not in ('inspection', 'paperwork') or p_time not in ('morning', 'afternoon', 'evening')
     or p_date is null or p_date < v_today or p_date > v_today + 30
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
