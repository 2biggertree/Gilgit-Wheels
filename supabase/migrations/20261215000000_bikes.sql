-- Motorbikes, listed alongside cars. A bike is body_type 'bike'; each model
-- says which kind of vehicle it is (Honda and Suzuki make both).
alter type public.body_type add value if not exists 'bike';

alter table public.models
  add column kind text not null default 'car' check (kind in ('car', 'bike'));

-- A bike model must be posted as a bike, and a car model as anything else.
create or replace function public.listings_kind()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select kind = 'bike' from public.models where id = new.model_id) is distinct from (new.body_type::text = 'bike') then
    raise exception 'MODEL_MAKE_MISMATCH' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger listings_kind
  before insert or update of model_id, body_type on public.listings
  for each row execute function public.listings_kind();
