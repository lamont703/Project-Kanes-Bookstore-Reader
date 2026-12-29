-- First-party customer tracking (KD's item 5). Not run: it needs its own yes,
-- because the only database is the live one. Undo: supabase/proposed/first_party_analytics_undo.sql
--
-- Decisions this follows (Lamont, 2026-12-29):
--   * Nothing is recorded until the visitor opts in to analytics.
--   * The marketing opt-in is what links browsing to a signed-in account.
--   * Browsing from before sign-in is added to the account at sign-in, but only
--     browsing recorded while marketing consent was on (linkable = true).
--   * Turning tracking off just stops recording. Saved rows stay.
--   * Kept indefinitely for now: there is no deletion job.
--   * An admin can delete one customer's browsing (app/api/admin/analytics/customer).
--   * Only admins can read it. Employees get nothing.
--
-- Nothing here is reachable from a browser. /api/t calls analytics_record()
-- with the service role; Insights reads server-side with the service role.

begin;
set local lock_timeout = '3s';

-- A browser that opted in. The id is a random first-party cookie, created only after consent.
create table public.analytics_visitors (
  id              uuid primary key,
  -- The account last linked to this browser (signed in with marketing consent on).
  user_id         uuid references public.users(id) on delete set null,
  first_seen_at   timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  first_source    text check (length(first_source)   <= 100),
  first_medium    text check (length(first_medium)   <= 100),
  first_campaign  text check (length(first_campaign) <= 100)
);
create index analytics_visitors_user on public.analytics_visitors (user_id) where user_id is not null;
create index analytics_visitors_seen on public.analytics_visitors (last_seen_at);

-- A visit: a new one starts after 30 minutes without activity.
create table public.analytics_sessions (
  id              uuid primary key,
  visitor_id      uuid not null references public.analytics_visitors(id) on delete cascade,
  started_at      timestamptz not null default now(),
  last_event_at   timestamptz not null default now(),
  landing_path    text check (length(landing_path)  <= 300),
  referrer_host   text check (length(referrer_host) <= 200),
  utm_source      text check (length(utm_source)    <= 100),
  utm_medium      text check (length(utm_medium)    <= 100),
  utm_campaign    text check (length(utm_campaign)  <= 100),
  device          text check (device in ('mobile', 'tablet', 'desktop')),
  -- From Vercel's location headers. No IP address is stored.
  country         text check (length(country) <= 2),
  region          text check (length(region)  <= 10),
  city            text check (length(city)    <= 100),
  page_views      integer not null default 0
);
create index analytics_sessions_started on public.analytics_sessions (started_at);
create index analytics_sessions_visitor on public.analytics_sessions (visitor_id);

-- One row per thing a visitor did. Genre and category come from the book row, not the browser.
create table public.analytics_events (
  id              bigint generated always as identity primary key,
  occurred_at     timestamptz not null default now(),
  name            text not null check (name in ('session_start', 'page_view', 'item_view', 'list_view',
                                                'filter', 'search', 'add_to_cart')),
  session_id      uuid not null references public.analytics_sessions(id) on delete cascade,
  visitor_id      uuid not null references public.analytics_visitors(id) on delete cascade,
  -- Set only when the visitor had marketing consent on, now or when the event was recorded.
  user_id         uuid references public.users(id) on delete cascade,
  -- Marketing consent was on when this was recorded, so it may be linked to an account later.
  linkable        boolean not null default false,
  path            text not null check (length(path) <= 300),
  page_type       text check (page_type in ('home', 'browse', 'book', 'product', 'morefunk', 'cart', 'checkout',
                                            'book-club', 'read', 'game', 'account', 'info', 'other')),
  book_id         uuid references public.books(id) on delete set null,   -- books and merch share this table
  genre           text references public.book_genres(name)      on update cascade on delete set null,
  merch_category  text references public.merch_categories(name) on update cascade on delete set null,
  props           jsonb not null default '{}'::jsonb
                  check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 2000),
  check (user_id is null or linkable)
);
create index analytics_events_time     on public.analytics_events (occurred_at);
create index analytics_events_session  on public.analytics_events (session_id);
create index analytics_events_visitor  on public.analytics_events (visitor_id);
create index analytics_events_book     on public.analytics_events (book_id, occurred_at) where book_id is not null;
create index analytics_events_user     on public.analytics_events (user_id, occurred_at) where user_id is not null;
create index analytics_events_unlinked on public.analytics_events (visitor_id) where user_id is null and linkable;

alter table public.analytics_visitors enable row level security;
alter table public.analytics_sessions enable row level security;
alter table public.analytics_events   enable row level security;
revoke all on public.analytics_visitors, public.analytics_sessions, public.analytics_events from anon, authenticated;
grant select on public.analytics_visitors, public.analytics_sessions, public.analytics_events to authenticated;
create policy "admin reads visitors" on public.analytics_visitors for select to authenticated using (public.is_admin());
create policy "admin reads sessions" on public.analytics_sessions for select to authenticated using (public.is_admin());
create policy "admin reads events"   on public.analytics_events   for select to authenticated using (public.is_admin());

-- Records one batch from /api/t. The server has already checked consent, the
-- event names, paths and props, and decides p.user_id itself from the sign-in
-- cookie: set only when signed in with marketing consent on.
--
-- p = { visitor_id, session_id, user_id | null, linkable,
--       session: { landing_path, referrer_host, utm_source, utm_medium, utm_campaign,
--                  device, country, region, city } | null,
--       events: [ { name, at (ms), path, page_type, book_id | null, props } ] }
create function public.analytics_record(p jsonb)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_visitor  uuid    := (p->>'visitor_id')::uuid;
  v_session  uuid    := (p->>'session_id')::uuid;
  v_user     uuid    := nullif(p->>'user_id', '')::uuid;
  v_linkable boolean := coalesce((p->>'linkable')::boolean, false);
  s          jsonb   := coalesce(p->'session', '{}'::jsonb);
  e          jsonb;
  v_at       timestamptz;
  v_book     uuid;
  v_genre    text;
  v_cat      text;
  v_views    integer := 0;
begin
  if v_user is not null and not v_linkable then
    raise exception 'user_without_marketing_consent';
  end if;

  insert into public.analytics_visitors as v (id, user_id, first_source, first_medium, first_campaign)
  values (v_visitor, v_user, s->>'utm_source', s->>'utm_medium', s->>'utm_campaign')
  on conflict (id) do update
    set last_seen_at = now(),
        user_id      = coalesce(excluded.user_id, v.user_id);

  insert into public.analytics_sessions as x
    (id, visitor_id, landing_path, referrer_host, utm_source, utm_medium, utm_campaign, device, country, region, city)
  values
    (v_session, v_visitor, s->>'landing_path', s->>'referrer_host', s->>'utm_source', s->>'utm_medium',
     s->>'utm_campaign', s->>'device', s->>'country', s->>'region', s->>'city')
  on conflict (id) do update set last_event_at = now()
    where x.visitor_id = excluded.visitor_id;

  -- A session id that belongs to another browser is refused, not merged.
  if not exists (select 1 from public.analytics_sessions where id = v_session and visitor_id = v_visitor) then
    raise exception 'session_visitor_mismatch';
  end if;

  for e in select value from jsonb_array_elements(coalesce(p->'events', '[]'::jsonb)) limit 50 loop
    v_book := null; v_genre := null; v_cat := null;
    if (e->>'book_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select b.id, b.genre, b.merch_category into v_book, v_genre, v_cat
      from public.books b where b.id = (e->>'book_id')::uuid;
    end if;
    -- The browser's clock is trusted only within the last hour.
    v_at := coalesce(to_timestamp((e->>'at')::double precision / 1000), now());
    v_at := least(now(), greatest(now() - interval '1 hour', v_at));

    insert into public.analytics_events
      (occurred_at, name, session_id, visitor_id, user_id, linkable, path, page_type, book_id, genre, merch_category, props)
    values
      (v_at, e->>'name', v_session, v_visitor, v_user, v_linkable, coalesce(e->>'path', '/'), e->>'page_type',
       v_book, v_genre, v_cat, coalesce(e->'props', '{}'::jsonb));

    if e->>'name' = 'page_view' then v_views := v_views + 1; end if;
  end loop;

  if v_views > 0 then
    update public.analytics_sessions set page_views = page_views + v_views where id = v_session;
  end if;

  -- Signed in with marketing consent on: this browser's earlier browsing that was
  -- recorded with marketing consent on, and not yet linked, joins the account.
  if v_user is not null then
    update public.analytics_events set user_id = v_user
    where visitor_id = v_visitor and user_id is null and linkable;
  end if;
end;
$$;

revoke all on function public.analytics_record(jsonb) from public, anon, authenticated;
grant execute on function public.analytics_record(jsonb) to service_role;

commit;
