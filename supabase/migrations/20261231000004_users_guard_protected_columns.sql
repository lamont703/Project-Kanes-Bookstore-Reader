-- Security item 1 (Dec 30 review): signed-in customers could change any column
-- of their own users row, including role (making themselves admin), is_banned,
-- email, stripe_customer_id and ghl_contact_id. Policy users_update_own only
-- checks that the row is their own.
--
-- From now on a signed-in customer may change only their profile columns.
-- The server (service role), the database itself and admins may change anything.
-- The function runs with the caller's own access (not SECURITY DEFINER), so
-- current_user tells a customer ('authenticated') from the server.
create or replace function public.users_guard_protected_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  allowed text[] := array['full_name','display_name','phone','mailing_address','date_of_birth','tshirt_size','updated_at'];
begin
  -- The server and the database itself may change anything, and so may admins.
  if current_user not in ('anon', 'authenticated') or public.is_admin() then
    return new;
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Only an admin can change that' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger trg_users_guard_protected_columns
  before update on public.users
  for each row execute function public.users_guard_protected_columns();
