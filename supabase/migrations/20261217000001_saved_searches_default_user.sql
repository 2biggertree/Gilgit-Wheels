-- The app inserts a saved search without sending user_id; fill it from the session like favourites does.
alter table public.saved_searches alter column user_id set default auth.uid();
