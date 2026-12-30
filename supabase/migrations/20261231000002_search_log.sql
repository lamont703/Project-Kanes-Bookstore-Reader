-- Site search log (KD item 9). Every search on Browse, whether or not the
-- visitor accepted tracking. Nothing that identifies the visitor is stored
-- unless they are signed in with Marketing on (then user_id). Written only by
-- the site's server (service role); only admins can read it.
create table public.search_log (
  id            bigint generated always as identity primary key,
  -- Rounded to the hour, so a search can't be matched to a visit by its time.
  searched_at   timestamptz not null default date_trunc('hour', now())
                check (searched_at = date_trunc('hour', searched_at)),
  term          text not null check (length(term) between 2 and 100 and term = lower(term)),
  -- The genre filter that was on, if any.
  genre         text check (length(genre) <= 100),
  -- Books the visitor was shown, as the page counts them.
  results       integer not null check (results >= 0),
  -- Published merch whose title matches (search doesn't show merch).
  merch_matches integer not null default 0 check (merch_matches >= 0),
  -- Anything in the store matches: a book in any genre, or merch.
  carried       boolean not null,
  -- Analytics was on.
  consented     boolean not null,
  -- Only when signed in with Marketing on. Deleted with the account.
  user_id       uuid references public.users(id) on delete cascade
);
create index search_log_searched_at on public.search_log (searched_at);
create index search_log_term on public.search_log (term);
create index search_log_user on public.search_log (user_id) where user_id is not null;

alter table public.search_log enable row level security;
revoke all on public.search_log from anon, authenticated;
grant select on public.search_log to authenticated;
create policy "admins read search_log" on public.search_log
  for select to authenticated using (public.is_admin());

-- Searches dropped because they looked like personal details: a count per day,
-- never the text.
create table public.search_log_hidden (
  day   date primary key,
  count integer not null default 0 check (count >= 0)
);
alter table public.search_log_hidden enable row level security;
revoke all on public.search_log_hidden from anon, authenticated;
grant select on public.search_log_hidden to authenticated;
create policy "admins read search_log_hidden" on public.search_log_hidden
  for select to authenticated using (public.is_admin());

-- Adds one to today's hidden count (the route can't do this in one statement
-- through the API otherwise).
create or replace function public.search_log_hide()
returns void language sql security definer set search_path = ''
as $$
  insert into public.search_log_hidden (day, count)
  values ((now() at time zone 'America/New_York')::date, 1)
  on conflict (day) do update set count = public.search_log_hidden.count + 1
$$;
revoke all on function public.search_log_hide() from public, anon, authenticated;
grant execute on function public.search_log_hide() to service_role;
