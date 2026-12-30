-- GoHighLevel's totals for each of Kane's bulk emails and email campaigns
-- (KD item 10). Totals only: GoHighLevel's stats have no per-person data and
-- none is stored. Written by the site's server; admins only.
create table public.ghl_email_stats (
  id                bigint generated always as identity primary key,
  ghl_source        text not null check (ghl_source in ('bulk-actions', 'email-campaigns')),
  -- The id the totals path needs (the list row's sourceId for bulk emails).
  ghl_source_id     text not null check (length(ghl_source_id) between 1 and 100),
  -- The list row's own id, kept for reference.
  ghl_row_id        text check (length(ghl_row_id) <= 100),
  name              text check (length(name) <= 300),
  subject           text check (length(subject) <= 300),
  status            text check (length(status) <= 40),
  completed_at      timestamptz,
  -- Totals, straight from GoHighLevel.
  sent              integer check (sent >= 0),
  accepted          integer check (accepted >= 0),
  delivered         integer check (delivered >= 0),
  opened            integer check (opened >= 0),
  clicked           integer check (clicked >= 0),
  unsubscribed      integer check (unsubscribed >= 0),
  complained        integer check (complained >= 0),
  hard_bounced      integer check (hard_bounced >= 0),   -- permanentFail
  soft_bounced      integer check (soft_bounced >= 0),   -- temporaryFail
  rejected          integer check (rejected >= 0),
  failed            integer check (failed >= 0),
  replied           integer check (replied >= 0),
  stats_fetched_at  timestamptz,
  -- Marketing or not (section 2). include_override is the admin's choice and
  -- always wins; null means "use the rules".
  is_marketing      boolean not null default true,
  excluded_reason   text check (length(excluded_reason) <= 100),
  include_override  boolean,
  first_seen_at     timestamptz not null default now(),
  constraint ghl_email_stats_source_unique unique (ghl_source, ghl_source_id)
);
create index ghl_email_stats_completed on public.ghl_email_stats (completed_at);

alter table public.ghl_email_stats enable row level security;
revoke all on public.ghl_email_stats from anon, authenticated;
grant select, update (include_override) on public.ghl_email_stats to authenticated;
create policy "admins read ghl_email_stats" on public.ghl_email_stats
  for select to authenticated using (public.is_admin());
create policy "admins set include_override" on public.ghl_email_stats
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
