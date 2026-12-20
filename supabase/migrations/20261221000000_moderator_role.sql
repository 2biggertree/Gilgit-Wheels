-- A third role for staff who review ads (its own migration: a new enum value cannot be used in the same transaction).
alter type public.user_role add value if not exists 'moderator';
