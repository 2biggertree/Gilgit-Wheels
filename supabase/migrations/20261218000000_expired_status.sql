-- Ads that ran their 60 days. (Its own migration: a new enum value cannot be used in the same transaction.)
alter type public.listing_status add value if not exists 'expired';
