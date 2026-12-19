-- Saved ads (favourites) and saved searches. Private to their owner.

create table public.favourites (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
create index favourites_user_idx on public.favourites (user_id, created_at desc);

create table public.saved_searches (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  query        text not null check (char_length(query) <= 500),   -- the search page's URL parameters
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()                 -- ads published after this count as new
);
create index saved_searches_user_idx on public.saved_searches (user_id, created_at desc);

alter table public.favourites     enable row level security;
alter table public.saved_searches enable row level security;

create policy favourites_read   on public.favourites for select using (user_id = auth.uid());
create policy favourites_delete on public.favourites for delete using (user_id = auth.uid());
-- Only ads the public can see may be saved.
create policy favourites_insert on public.favourites for insert with check (
  user_id = auth.uid() and not public.is_banned()
  and exists (select 1 from public.listings_public p where p.id = listing_id));

create policy searches_read   on public.saved_searches for select using (user_id = auth.uid());
create policy searches_insert on public.saved_searches for insert with check (user_id = auth.uid() and not public.is_banned());
create policy searches_update on public.saved_searches for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy searches_delete on public.saved_searches for delete using (user_id = auth.uid());

-- Limits keep the lists usable: 200 saved ads, 10 saved searches.
create or replace function public.saved_limits()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'favourites' then
    if (select count(*) from public.favourites where user_id = new.user_id) >= 200 then
      raise exception 'FAVOURITE_LIMIT' using errcode = 'P0001';
    end if;
  elsif (select count(*) from public.saved_searches where user_id = new.user_id) >= 10 then
    raise exception 'SEARCH_LIMIT' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger favourites_limit before insert on public.favourites for each row execute function public.saved_limits();
create trigger searches_limit   before insert on public.saved_searches for each row execute function public.saved_limits();
