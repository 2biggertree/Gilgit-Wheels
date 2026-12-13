-- Sign-up collects the person's name, WhatsApp number and town.
alter table public.profiles add column town_id int references public.towns (id);

-- The details arrive as sign-up metadata, which the client controls: keep only
-- valid values, and never let a bad one stop the account being created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := nullif(left(btrim(coalesce(meta ->> 'full_name', '')), 80), '');
  v_whatsapp text := meta ->> 'whatsapp';
  v_town int;
begin
  if coalesce(v_whatsapp, '') !~ '^\+92[0-9]{10}$' then
    v_whatsapp := null;
  end if;
  if coalesce(meta ->> 'town_id', '') ~ '^[0-9]{1,6}$' then
    select id into v_town from public.towns where id = (meta ->> 'town_id')::int;
  end if;

  insert into public.profiles (id, phone, email, full_name, whatsapp, town_id)
  values (
    new.id,
    case when new.phone is null or new.phone = '' then null else '+' || ltrim(new.phone, '+') end,
    nullif(new.email, ''),
    v_name,
    v_whatsapp,
    v_town
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
