-- Moderator: reviews ads, reports, users (ban) and flagged chassis numbers. Not payments, settings, dealers,
-- promotions, the audit log or roles; those stay with admins. Every moderator action is audit-logged like an admin's.

create or replace function public.is_moderator()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('moderator', 'admin') and not banned
  );
$$;

-- Staff now includes moderators (listing rules that exempt staff, e.g. status changes on other people's ads).
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_admin()
      or public.is_moderator()
      or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
                  'service_role') = 'service_role';
$$;

-- Moderators can see and act on what moderation needs.
drop policy profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select using (id = auth.uid() or public.is_moderator());
drop policy profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update using (id = auth.uid() or public.is_moderator())
  with check (id = auth.uid() or public.is_moderator());

drop policy listings_owner_read on public.listings;
create policy listings_owner_read on public.listings for select using (owner_id = auth.uid() or public.is_moderator());
drop policy listings_update on public.listings;
create policy listings_update on public.listings for update
  using ((owner_id = auth.uid() and not public.is_banned()) or public.is_moderator())
  with check ((owner_id = auth.uid() and not public.is_banned()) or public.is_moderator());

drop policy photos_read on public.listing_photos;
create policy photos_read on public.listing_photos for select using (
  public.listing_is_public(listing_id) or public.owns_listing(listing_id) or public.is_moderator());

drop policy reports_admin on public.reports;
create policy reports_admin on public.reports for select using (public.is_moderator());
drop policy reports_admin_update on public.reports;
create policy reports_admin_update on public.reports for update using (public.is_moderator()) with check (public.is_moderator());

drop policy flagged_admin on public.flagged_chassis;
create policy flagged_admin on public.flagged_chassis for all using (public.is_moderator()) with check (public.is_moderator());

-- Profiles: a moderator can ban or unban ordinary users, never staff, and can never change a role.
create or replace function public.profiles_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then
    if not (old.role = 'user' and new.role = 'dealer'
            and exists (select 1 from public.dealers where owner_id = new.id)) then
      new.role := old.role;
    end if;
    new.banned := old.banned;
    new.phone  := old.phone;
    new.email  := old.email;
  else
    if not public.is_admin() and public.is_moderator() then
      new.role  := old.role;
      new.phone := old.phone;
      new.email := old.email;
      if old.role in ('admin', 'moderator') then
        new.banned := old.banned;
      end if;
    end if;
    if public.is_moderator() and (new.banned is distinct from old.banned or new.role is distinct from old.role) then
      insert into public.admin_log (admin_id, action, target_type, target_id, payload)
      values (auth.uid(),
              case when new.banned and not old.banned then 'ban_user'
                   when old.banned and not new.banned then 'unban_user'
                   else 'change_role' end,
              'profile', new.id::text,
              jsonb_build_object('role', new.role, 'banned', new.banned));
    end if;
  end if;
  return new;
end;
$$;

-- Ads: moderator status changes are logged too.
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
      -- Editing a live ad sends it back to review unless the dealer is verified.
      if new.status = old.status and old.status = 'live' and not coalesce(v_dealer.verified, false) then
        new.status := 'pending';
      end if;
    elsif public.is_moderator() and new.status is distinct from old.status then
      insert into public.admin_log (admin_id, action, target_type, target_id, payload)
      values (auth.uid(), 'listing_' || new.status::text, 'listing', new.id::text,
              jsonb_build_object('from', old.status, 'to', new.status));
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
  new.updated_at := now();
  return new;
end;
$$;



