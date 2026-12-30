-- Undo for 20261231000001_interest_groups.sql. Deletes everything these tables hold.
-- Doesn't remove interest- tags already in GoHighLevel.
drop function if exists public.interest_groups_desired(uuid);
drop table if exists public.email_sends;
drop table if exists public.marketing_withdrawals;
drop table if exists public.interest_tag_blocks;
drop table if exists public.interest_tags;
drop table if exists public.book_characters;
