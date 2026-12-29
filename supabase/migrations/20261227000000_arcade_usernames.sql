-- Komet Arcade usernames. Run on production 2026-12-27.
-- Undo: supabase/proposed/arcade_usernames_undo.sql
--
-- Adds two tables, two functions and a trigger. Changes no existing table; the
-- only link to one is arcade_players.user_id -> users.id.
-- Existing members get no row until they choose a username themselves. Never
-- fill this from users.display_name: it can hold the email address.

begin;

-- Give up rather than queue behind (and block) live traffic on public.users.
set local lock_timeout = '3s';

create table public.arcade_players (
  user_id    uuid primary key references public.users(id) on delete cascade,
  username   text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- "KometFan" and "kometfan" are the same name.
create unique index arcade_players_username_key on public.arcade_players (lower(username));

-- Names nobody may take. Admins can add to it. whole_name = false blocks the
-- word anywhere inside a username, so keep short or ambiguous words out of it.
create table public.arcade_blocked_names (
  word       text primary key check (word ~ '^[a-z]{3,20}$'),
  whole_name boolean not null default false
);
insert into public.arcade_blocked_names (word, whole_name) values
  ('admin', true), ('administrator', true), ('moderator', true), ('staff', true),
  ('support', true), ('kane', true), ('kanesbookstore', true), ('kaneskomets', true),
  ('fuck', false), ('shit', false), ('bitch', false), ('cunt', false), ('pussy', false),
  ('whore', false), ('nigger', false), ('nigga', false), ('faggot', false),
  ('porn', false), ('hitler', false), ('nazi', false);

-- Lower-cases, reads common digit swaps as letters (sh1t) and drops the rest.
create function public.arcade_plain_name(name text) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.regexp_replace(
    pg_catalog.translate(pg_catalog.lower(name), '013457', 'oieast'), '[^a-z]', '', 'g')
$$;

-- In the database, not just the screen, so calling the API directly can't skip it.
create function public.arcade_check_username() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  plain text := public.arcade_plain_name(new.username);
begin
  if exists (
    select 1 from public.arcade_blocked_names b
    where case when b.whole_name then plain = b.word else pg_catalog.strpos(plain, b.word) > 0 end
  ) then
    raise exception 'username_not_allowed' using errcode = 'check_violation';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
revoke all on function public.arcade_check_username() from public, anon, authenticated;

create trigger arcade_check_username
  before insert or update of username on public.arcade_players
  for each row execute function public.arcade_check_username();

alter table public.arcade_players       enable row level security;
alter table public.arcade_blocked_names enable row level security;

-- Players can only touch their own row, and only its username. The boards will
-- show other players' names through a function that returns the name alone, so
-- account ids stay private.
revoke all on public.arcade_players, public.arcade_blocked_names from anon, authenticated;
grant select, delete                on public.arcade_players to authenticated;
grant insert (user_id, username)    on public.arcade_players to authenticated;
grant update (username)             on public.arcade_players to authenticated;
grant select, insert, update, delete on public.arcade_blocked_names to authenticated;

create policy "see own username" on public.arcade_players for select to authenticated
  using (auth.uid() = user_id or is_admin());
create policy "choose own username" on public.arcade_players for insert to authenticated
  with check (auth.uid() = user_id and not is_banned());
create policy "change own username" on public.arcade_players for update to authenticated
  using ((auth.uid() = user_id and not is_banned()) or is_admin())
  with check ((auth.uid() = user_id and not is_banned()) or is_admin());
create policy "admin removes usernames" on public.arcade_players for delete to authenticated
  using (is_admin());
create policy "admin manages blocked names" on public.arcade_blocked_names for all to authenticated
  using (is_admin()) with check (is_admin());

commit;
