-- Report abuse limits. The app sends a salted hash of the visitor's IP
-- (never the IP itself); anonymous visitors can report, but not flood.
alter table public.reports add column ip_hash text;
create index reports_ip_idx on public.reports (ip_hash, created_at) where ip_hash is not null;

create or replace function public.reports_limits()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.ip_hash is not null and (
       select count(*) from public.reports
       where ip_hash = new.ip_hash and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'REPORT_RATE_LIMIT' using errcode = 'P0001';
  end if;
  if auth.uid() is not null and (
       select count(*) from public.reports
       where reporter_id = auth.uid() and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'REPORT_RATE_LIMIT' using errcode = 'P0001';
  end if;
  -- The same person reporting the same ad twice in a day adds nothing.
  if exists (
       select 1 from public.reports
       where listing_id = new.listing_id and created_at > now() - interval '1 day'
         and ((new.ip_hash is not null and ip_hash = new.ip_hash)
           or (auth.uid() is not null and reporter_id = auth.uid()))) then
    raise exception 'REPORT_DUPLICATE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger reports_limits
  before insert on public.reports
  for each row execute function public.reports_limits();
