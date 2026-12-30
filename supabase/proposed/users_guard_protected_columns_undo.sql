-- Undo for migration 20261231000004_users_guard_protected_columns.sql.
-- Reopens security item 1: signed-in customers can again change every column
-- of their own users row, role included.
drop trigger if exists trg_users_guard_protected_columns on public.users;
drop function if exists public.users_guard_protected_columns();
