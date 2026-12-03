
create or replace function public.assign_admin_by_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(new.email) = 'koyiladataroonn456@gmail.com' then
    insert into public.user_roles (user_id, role) values (new.id, 'admin')
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function public.assign_admin_by_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_assign_first_admin on auth.users;
create trigger on_auth_user_created_assign_admin
  after insert on auth.users
  for each row execute function public.assign_admin_by_email();

drop function if exists public.assign_first_admin();
