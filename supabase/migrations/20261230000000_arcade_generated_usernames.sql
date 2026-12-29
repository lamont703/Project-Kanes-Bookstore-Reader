-- Komet Arcade: the site gives each player a username to start with.
-- NOT RUN YET. Needs a separate yes before it runs on production.
-- Needs 20261227000000_arcade_usernames.sql first.
-- Undo: supabase/proposed/arcade_generated_usernames_undo.sql
--
-- KD (2026-12-30): easier if the site makes the username than if each player
-- has to. Players can still change it to one they type, exactly as before:
-- this changes none of the existing rules on arcade_players.
--
-- Adds one table (the words names are made from) and one function. Changes no
-- existing table, policy or row: players who already chose a name keep it, and
-- nobody gets a name until they ask for one (posting their first score).
--
-- Names are WordWord + 4 digits, e.g. StellarPilot4821. Never built from the
-- person's own name or email: the boards are public, and users.display_name
-- can hold an email address.

begin;

-- Give up rather than queue behind (and block) live traffic.
set local lock_timeout = '3s';

-- The words names are made from. KD hasn't approved these yet, so they live in
-- a table, not in code: change them in the Supabase table editor (or with SQL)
-- at any time, with no migration and no deploy. 'first' words come first,
-- 'second' words after, then four digits. Eight letters at most each, so the
-- longest name (8 + 8 + 4) still fits the 20-character username limit.
create table public.arcade_name_words (
  part text not null check (part in ('first', 'second')),
  word text not null check (word ~ '^[A-Z][a-z]{1,7}$'),
  primary key (part, word)
);

insert into public.arcade_name_words (part, word) values
  ('first', 'Cosmic'),  ('first', 'Stellar'), ('first', 'Lunar'),   ('first', 'Solar'),
  ('first', 'Astro'),   ('first', 'Nova'),    ('first', 'Orbit'),   ('first', 'Galactic'),
  ('first', 'Nebula'),  ('first', 'Rocket'),  ('first', 'Starry'),  ('first', 'Meteor'),
  ('first', 'Quasar'),  ('first', 'Radiant'), ('first', 'Swift'),   ('first', 'Bold'),
  ('first', 'Lucky'),   ('first', 'Brave'),   ('first', 'Mighty'),  ('first', 'Bright'),
  ('second', 'Komet'),  ('second', 'Reader'), ('second', 'Rider'),  ('second', 'Pilot'),
  ('second', 'Voyager'),('second', 'Ranger'), ('second', 'Explorer'),('second', 'Dreamer'),
  ('second', 'Seeker'), ('second', 'Traveler'),('second', 'Captain'),('second', 'Scout'),
  ('second', 'Wanderer'),('second', 'Pages'), ('second', 'Bookworm'),('second', 'Falcon'),
  ('second', 'Phoenix'),('second', 'Tiger'),  ('second', 'Panda'),  ('second', 'Otter');

alter table public.arcade_name_words enable row level security;
revoke all on public.arcade_name_words from anon, authenticated;
grant select, insert, update, delete on public.arcade_name_words to authenticated;
create policy "admin manages name words" on public.arcade_name_words for all to authenticated
  using (is_admin()) with check (is_admin());

-- Gives the signed-in player a username if they have none, and returns their
-- username either way, so calling it twice is harmless. The existing trigger
-- (arcade_check_username) still checks every name it makes against the blocked
-- list, and the unique index still keeps names unique.
create function public.arcade_generate_username() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  existing text;
  first_word text;
  second_word text;
  candidate text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.users u
                 where u.id = me and not u.is_banned and u.deleted_at is null) then
    raise exception 'not_allowed';
  end if;

  select p.username into existing from public.arcade_players p where p.user_id = me;
  if existing is not null then return existing; end if;

  for attempt in 1..25 loop
    select w.word into first_word  from public.arcade_name_words w
      where w.part = 'first'  order by pg_catalog.random() limit 1;
    select w.word into second_word from public.arcade_name_words w
      where w.part = 'second' order by pg_catalog.random() limit 1;
    if first_word is null or second_word is null then raise exception 'no_name_words'; end if;

    candidate := first_word || second_word
      || pg_catalog.lpad((pg_catalog.floor(pg_catalog.random() * 10000))::int::text, 4, '0');
    begin
      insert into public.arcade_players (user_id, username) values (me, candidate);
      return candidate;
    exception
      when unique_violation then
        -- The name is taken, or a parallel call already gave this player one.
        select p.username into existing from public.arcade_players p where p.user_id = me;
        if existing is not null then return existing; end if;
      when check_violation then
        null;  -- the blocked-words check refused it (digits read as letters); try another
    end;
  end loop;
  raise exception 'username_generation_failed';
end
$$;

revoke all on function public.arcade_generate_username() from public, anon;
grant execute on function public.arcade_generate_username() to authenticated;

commit;
