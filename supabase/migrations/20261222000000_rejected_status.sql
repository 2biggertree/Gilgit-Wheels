-- An ad a moderator refused, with a reason; the seller can fix it and resubmit. (Own migration: a new enum value
-- cannot be used in the same transaction.)
alter type public.listing_status add value if not exists 'rejected';
