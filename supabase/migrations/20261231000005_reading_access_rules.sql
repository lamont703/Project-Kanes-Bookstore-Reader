-- Security item 2, step 1 of 2 (Dec 30 review): only people who may read a
-- book can read its pages, page text and illustrations. Same rule as
-- lib/reading/rules.ts: admins (any book), employees (published), whoever has
-- it in their library (bought, gift, sign-up pick), and active Book Club members
-- on this month's and earlier selections (New York time).
-- Run on production on its own on 2026-12-30, after f6dd3b3 was live on main.
-- Step 2 (private file folders) is still in supabase/proposed/reading_access.sql.
-- Undo: the "Undo step 1" part of supabase/proposed/reading_access_undo.sql.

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
