-- Payment accounts are now a list the admin edits (JazzCash, NayaPay, several banks...), so an order records
-- the name of the account the buyer paid into instead of one of three fixed words. Old orders keep theirs.
alter table public.orders drop constraint if exists orders_method_check;
alter table public.orders add constraint orders_method_length check (method is null or char_length(method) between 1 and 40);

-- The buyer says they have paid: account name, transaction id and an optional screenshot.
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
  if char_length(btrim(coalesce(p_method, ''))) not between 1 and 40
     or char_length(btrim(coalesce(p_txn, ''))) not between 4 and 40
     or (p_proof is not null and left(p_proof, length(prefix)) <> prefix) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  update public.orders
     set status = 'submitted', method = btrim(p_method), txn_id = btrim(p_txn), proof_path = p_proof,
         note = null, submitted_at = now()
   where id = p_order;
end;
$$;
