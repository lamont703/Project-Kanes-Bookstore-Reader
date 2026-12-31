-- Undo for supabase/proposed/reading_access.sql. Reopens security item 2.
-- Undo step 2 before step 1 (the reverse of the order they were run).

-- Undo step 2: the folders public again, as before.
begin;
drop policy if exists admin_read_pages on storage.objects;
drop policy if exists admin_read_illustrations on storage.objects;
update storage.buckets set public = true
  where id in ('book-pages', 'book-illustrations', 'book-docs');
create policy public_read_pages on storage.objects
  for select using (bucket_id = 'book-pages');
create policy public_read_illustrations on storage.objects
  for select using (bucket_id = 'book-illustrations');
commit;

-- Undo step 1: the old rules back, word for word.
begin;
drop policy if exists book_pages_select_readers on public.book_pages;
drop policy if exists book_illustrations_select_readers on public.book_illustrations;
create policy anyone_can_read_published_book_pages on public.book_pages
  for select using (exists (select 1 from public.books
    where books.id = book_pages.book_id and books.status = 'published'::public.book_status_enum));
create policy book_pages_select_owners on public.book_pages
  for select using (public.is_admin() or exists (select 1 from public.user_library
    where user_library.user_id = auth.uid() and user_library.book_id = book_pages.book_id));
create policy book_illustrations_select_owners on public.book_illustrations
  for select using (public.is_admin() or exists (select 1 from public.user_library
    where user_library.user_id = auth.uid() and user_library.book_id = book_illustrations.book_id));
drop function if exists public.can_read_book(uuid);
commit;

-- Then remove the two migration history lines added with steps 1 and 2.
