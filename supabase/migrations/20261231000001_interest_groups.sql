-- Interest groups for targeted emails.

-- Which characters appear in which books. KD ticks them in the book form; the
-- crew comes from lib/characters.ts and is stored alongside.
create table public.book_characters (
  book_id        uuid not null references public.books(id) on delete cascade,
  character_slug text not null check (character_slug ~ '^[a-z0-9-]{1,60}$'),
  crew_slug      text not null check (crew_slug in (
                   '3kg-syndicate', 'cozier-clan', 'vietnamese-cartel', 'the-riders',
                   'independent', 'kane', 'kanes-consorts', 'kanes-children')),
  created_at     timestamptz not null default now(),
  primary key (book_id, character_slug)
);
create index book_characters_crew on public.book_characters (crew_slug);
alter table public.book_characters enable row level security;
revoke all on public.book_characters from anon, authenticated;
grant select, insert, delete on public.book_characters to authenticated;
create policy "catalog editors read book_characters" on public.book_characters
  for select to authenticated using (public.is_catalog_editor());
create policy "catalog editors add book_characters" on public.book_characters
  for insert to authenticated with check (public.is_catalog_editor());
create policy "catalog editors remove book_characters" on public.book_characters
  for delete to authenticated using (public.is_catalog_editor());

-- The interest tags the site has put on each GoHighLevel contact.
-- Written only by the interest-sync function (service role).
create table public.interest_tags (
  user_id      uuid not null references public.users(id) on delete cascade,
  tag          text not null check (tag ~ '^interest-(genre|crew)-[a-z0-9-]{1,60}$'),
  reason       text not null check (reason in ('purchase', 'browsing')),
  qualified_at timestamptz not null,
  synced_at    timestamptz,
  primary key (user_id, tag)
);
create index interest_tags_tag on public.interest_tags (tag);
alter table public.interest_tags enable row level security;
revoke all on public.interest_tags from anon, authenticated;
grant select on public.interest_tags to authenticated;
create policy "admins read interest_tags" on public.interest_tags
  for select to authenticated using (public.is_admin());

-- Tags someone removed by hand in GoHighLevel: the site doesn't put them back.
-- Added by interest-sync; an admin can lift one (delete the row).
create table public.interest_tag_blocks (
  user_id    uuid not null references public.users(id) on delete cascade,
  tag        text not null check (tag ~ '^interest-(genre|crew)-[a-z0-9-]{1,60}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, tag)
);
alter table public.interest_tag_blocks enable row level security;
revoke all on public.interest_tag_blocks from anon, authenticated;
grant select, delete on public.interest_tag_blocks to authenticated;
create policy "admins read interest_tag_blocks" on public.interest_tag_blocks
  for select to authenticated using (public.is_admin());
create policy "admins lift interest_tag_blocks" on public.interest_tag_blocks
  for delete to authenticated using (public.is_admin());

-- When each person last turned Marketing off. Browsing from before this time
-- no longer counts toward a group. Written only by the marketing-off route.
create table public.marketing_withdrawals (
  user_id      uuid primary key references public.users(id) on delete cascade,
  withdrawn_at timestamptz not null default now()
);
alter table public.marketing_withdrawals enable row level security;
revoke all on public.marketing_withdrawals from anon, authenticated;
grant select on public.marketing_withdrawals to authenticated;
create policy "admins read marketing_withdrawals" on public.marketing_withdrawals
  for select to authenticated using (public.is_admin());

-- Each email sent to a group, logged by an admin after sending, with the
-- opens and clicks typed in from GoHighLevel's report.
create table public.email_sends (
  id         bigint generated always as identity primary key,
  tag        text not null check (tag ~ '^interest-(genre|crew)-[a-z0-9-]{1,60}$'),
  campaign   text not null check (campaign ~ '^[a-z0-9-]{1,100}$'),
  sent_at    timestamptz not null,
  recipients integer check (recipients >= 0),
  opened     integer check (opened >= 0),
  clicked    integer check (clicked >= 0),
  note       text check (length(note) <= 500),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.email_sends enable row level security;
revoke all on public.email_sends from anon, authenticated;
grant select, insert, update, delete on public.email_sends to authenticated;
create policy "admins read email_sends" on public.email_sends
  for select to authenticated using (public.is_admin());
create policy "admins log email_sends" on public.email_sends
  for insert to authenticated with check (public.is_admin());
create policy "admins edit email_sends" on public.email_sends
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins remove email_sends" on public.email_sends
  for delete to authenticated using (public.is_admin());

-- Who should be in which group right now: one row per person per tag. If a
-- person qualifies both ways, the purchase row wins. Readers only (no admins or
-- employees), not banned, not deleted, with a GoHighLevel contact. Purchases
-- only: gifted and Book Club books are in user_library, not orders, so they
-- never count. Genres are combined for grouping here; books keep their genre.
create or replace function public.interest_groups_desired(p_user uuid default null)
returns table (user_id uuid, tag text, reason text, qualified_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with people as (
    select u.id from public.users u
    where u.role = 'reader' and not coalesce(u.is_banned, false)
      and u.deleted_at is null and u.ghl_contact_id is not null
      and (p_user is null or u.id = p_user)
  ),
  genre_group as (
    select b.id as book_id,
           case b.genre
             when 'Self Help, Business & Money'                 then 'Self-Help'
             when 'Crime, Mystery, Thriller, Street Literature' then 'Crime'
             when 'Children & Young Readers'                    then 'Children'
             when 'Faith & Spirituality'                        then 'Spiritual'
             when 'Cooking, Food & Lifestyle'                   then 'Cooking'
             else b.genre
           end as grp
    from public.books b
    where b.product_type = 'book' and coalesce(b.genre, '') <> ''
  ),
  book_tag as (
    select book_id,
           'interest-genre-' || trim(both '-' from regexp_replace(lower(grp), '[^a-z0-9]+', '-', 'g')) as tag
    from genre_group
    union
    select book_id, 'interest-crew-' || crew_slug
    from public.book_characters
  ),
  bought as (
    select o.user_id, t.tag, 'purchase'::text as reason, min(o.placed_at) as qualified_at
    from public.orders o
    join public.order_items i on i.order_id = o.id
    join book_tag t on t.book_id = i.book_id
    where o.status in ('confirmed', 'fulfilled') and o.user_id in (select id from people)
    group by 1, 2
  ),
  viewed as (
    select e.user_id, t.tag, 'browsing'::text as reason, max(e.occurred_at) as qualified_at
    from public.analytics_events e
    join book_tag t on t.book_id = e.book_id
    left join public.marketing_withdrawals w on w.user_id = e.user_id
    where e.name = 'item_view' and e.linkable and e.user_id in (select id from people)
      and e.occurred_at > now() - interval '90 days'
      and (w.withdrawn_at is null or e.occurred_at > w.withdrawn_at)
    group by 1, 2
    having count(distinct e.book_id) >= 2
  )
  select * from bought
  union all
  select v.* from viewed v
  where not exists (select 1 from bought b where b.user_id = v.user_id and b.tag = v.tag)
$$;
revoke all on function public.interest_groups_desired(uuid) from public, anon, authenticated;
grant execute on function public.interest_groups_desired(uuid) to service_role;
