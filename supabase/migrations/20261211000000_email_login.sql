-- Email login: people sign in with an email code, so a contact phone can no
-- longer come from auth. Sellers give a WhatsApp number instead.

alter table public.profiles
  add column email    text,
  add column whatsapp text check (whatsapp ~ '^\+92[0-9]{10}$');

create unique index profiles_email_uniq on public.profiles (lower(email)) where email is not null;

-- Existing rows: copy the email from auth, and use a phone login number as WhatsApp.
update public.profiles p set email = u.email from auth.users u where u.id = p.id and u.email is not null;
update public.profiles set whatsapp = phone where whatsapp is null and phone ~ '^\+92[0-9]{10}$';

-- New auth users: record email and/or phone.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, phone, email)
  values (
    new.id,
    case when new.phone is null or new.phone = '' then null else '+' || ltrim(new.phone, '+') end,
    nullif(new.email, '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Users still cannot change their own role, ban flag, phone or email.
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
  elsif public.is_admin() and (new.banned is distinct from old.banned or new.role is distinct from old.role) then
    insert into public.admin_log (admin_id, action, target_type, target_id, payload)
    values (auth.uid(),
            case when new.banned and not old.banned then 'ban_user'
                 when old.banned and not new.banned then 'unban_user'
                 else 'change_role' end,
            'profile', new.id::text,
            jsonb_build_object('role', new.role, 'banned', new.banned));
  end if;
  return new;
end;
$$;

-- Private sellers need a WhatsApp number on file before they can post.
create or replace function public.listings_require_contact()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_staff() then
    return new;
  end if;
  if not exists (select 1 from public.dealers where owner_id = new.owner_id)
     and not exists (select 1 from public.profiles where id = new.owner_id and whatsapp is not null) then
    raise exception 'WHATSAPP_REQUIRED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger listings_require_contact
  before insert on public.listings
  for each row execute function public.listings_require_contact();

-- Public contact number: dealer WhatsApp, else the seller's WhatsApp.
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
  dl.name as dealer_name, dl.slug as dealer_slug, dl.verified as dealer_verified
from public.listings l
join public.makes mk on mk.id = l.make_id
join public.models md on md.id = l.model_id
join public.towns t on t.id = l.town_id
join public.districts d on d.id = t.district_id
join public.paperwork_statuses ps on ps.code = l.paperwork_status
join public.profiles pr on pr.id = l.owner_id
left join public.dealers dl on dl.id = l.dealer_id
where l.status in ('live', 'sold') and not pr.banned;
