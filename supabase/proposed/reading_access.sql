-- Security item 2 (Dec 30 review): anyone can read every published book.
-- Step 1 RAN on production 2026-12-30 (migration 20261231000005_reading_access_rules).
-- Step 2 NOT RUN. Each step needs its own yes, and both run only AFTER the reader code
-- (commit on staging: /api/read/[id]) is merged to main and live on Vercel.
-- Run each step on its own, in its own transaction. Undo: reading_access_undo.sql.

-- ============================================================================
-- Step 1 (database): only people who may read a book can read its pages,
-- page text and illustrations. Same rule as lib/reading/rules.ts.
-- ============================================================================
begin;

create or replace function public.can_read_book(p_book_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    -- Admins read anything; employees read published books (catalog checks).
    exists (
      select 1 from public.users u
      where u.id = auth.uid() and u.deleted_at is null
        and (u.role = 'admin'
             or (u.role = 'employee' and exists (
                   select 1 from public.books b
                   where b.id = p_book_id and b.status = 'published' and b.deleted_at is null)))
    )
    -- In their library: bought, admin gift, sign-up pick, monthly pick.
    or exists (
      select 1 from public.user_library l
      join public.users u on u.id = l.user_id and u.deleted_at is null
      where l.user_id = auth.uid() and l.book_id = p_book_id
    )
    -- Active Book Club members: this month's and earlier selections, New York time.
    or (
      exists (
        select 1 from public.user_subscriptions s
        where s.user_id = auth.uid() and s.plan = 'premium' and s.status = 'active'
      )
      and exists (
        select 1 from public.book_club_selections c
        join public.books b on b.id = c.book_id
        where c.book_id = p_book_id and b.status = 'published' and b.deleted_at is null
          and make_date(c.year, array_position(array['January','February','March','April','May','June',
                'July','August','September','October','November','December'], c.month), 1)
              <= (now() at time zone 'America/New_York')::date
      )
    )
$$;

revoke all on function public.can_read_book(uuid) from public;
grant execute on function public.can_read_book(uuid) to anon, authenticated, service_role;

-- book_pages: "anyone_can_read_published_book_pages" is the hole.
drop policy if exists anyone_can_read_published_book_pages on public.book_pages;
drop policy if exists book_pages_select_owners on public.book_pages;
create policy book_pages_select_readers on public.book_pages
  for select using (public.can_read_book(book_id));

-- book_illustrations: owners only today; members' selections were missing.
drop policy if exists book_illustrations_select_owners on public.book_illustrations;
create policy book_illustrations_select_readers on public.book_illustrations
  for select using (public.can_read_book(book_id));

commit;

-- Migration history line for step 1 (run right after it):
-- insert into supabase_migrations.schema_migrations (version, name, statements)
--   values ('<version>', 'reading_access_rules', array['<step 1 text>']);

-- ============================================================================
-- Step 2 (storage): the page, illustration and original-file folders stop being
-- public. The site hands out one-hour links (/api/read/[id]) instead.
-- Book covers (book-covers) and site page images (page-images) stay public.
-- ============================================================================
begin;

update storage.buckets set public = false
  where id in ('book-pages', 'book-illustrations', 'book-docs');

drop policy if exists public_read_pages on storage.objects;
drop policy if exists public_read_illustrations on storage.objects;

-- Admin book delete lists and removes these files from the browser, which
-- needs read access; the public read gave it until now.
create policy admin_read_pages on storage.objects
  for select using (bucket_id = 'book-pages' and public.is_admin());
create policy admin_read_illustrations on storage.objects
  for select using (bucket_id = 'book-illustrations' and public.is_admin());

commit;

-- Migration history line for step 2 (run right after it):
-- insert into supabase_migrations.schema_migrations (version, name, statements)
--   values ('<version>', 'reading_files_private', array['<step 2 text>']);
