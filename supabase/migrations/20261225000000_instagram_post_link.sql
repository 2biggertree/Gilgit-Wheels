-- An Instagram post is marked done with its link, and the buyer is told (bell) with a way to open it.
alter table public.service_requests
  add column post_url text check (post_url is null or (post_url ~ '^https://(www\.)?instagram\.com/[^\s]+$' and char_length(post_url) <= 300));

drop function if exists public.mark_service_done(uuid);
create or replace function public.mark_service_done(p_id uuid, p_url text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.service_requests%rowtype;
  v_user uuid;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  p_url := btrim(coalesce(p_url, ''));
  if p_url !~ '^https://(www\.)?instagram\.com/[^\s]+$' or char_length(p_url) > 300 then
    raise exception 'INVALID_URL' using errcode = 'P0001';
  end if;
  update public.service_requests
     set status = 'done', done_at = now(), done_by = auth.uid(), post_url = p_url
   where id = p_id and status = 'queued'
  returning * into r;
  if not found then raise exception 'ORDER_STATE' using errcode = 'P0001'; end if;
  select user_id into v_user from public.orders where id = r.order_id;
  perform public.notify(v_user, 'instagram_posted',
    jsonb_build_object('listing_id', r.listing_id, 'title', public.listing_title(r.listing_id), 'url', p_url), r.id::text);
  insert into public.admin_log (admin_id, action, target_type, target_id, payload)
  values (auth.uid(), 'service_done', 'service_request', p_id::text, jsonb_build_object('url', p_url));
end;
$$;
revoke execute on function public.mark_service_done(uuid, text) from public, anon;
grant execute on function public.mark_service_done(uuid, text) to authenticated;
