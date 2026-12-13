create schema if not exists private;

create table private.app_users (
  user_id uuid primary key references auth.users (id),
  display_name text not null unique
    check (display_name = btrim(display_name) and display_name ~ '[^[:space:]]')
);

create table private.app_admins (
  user_id uuid primary key references private.app_users (user_id)
);

alter table private.app_users enable row level security;
alter table private.app_admins enable row level security;
revoke all on private.app_users, private.app_admins from public, anon, authenticated, service_role;

-- 本人情報の取得に限って使う。表の所有権やRLSを迂回する権限は与えない。
create role atoyomin_account_reader nologin noinherit;
grant atoyomin_account_reader to postgres;
grant usage, create on schema private to atoyomin_account_reader;
grant select on private.app_users, private.app_admins to atoyomin_account_reader;

create policy "自分の台帳情報を参照できる"
on private.app_users for select to atoyomin_account_reader
using (user_id = auth.uid());

create policy "自分の管理権限を参照できる"
on private.app_admins for select to atoyomin_account_reader
using (user_id = auth.uid());

-- SQL本体は定義時に名前を解決し、検索パスや呼出元の指定に依存させない。
create function private.get_my_account()
returns table (display_name text, is_admin boolean)
language sql stable security definer
set search_path = ''
begin atomic
  select u.display_name, a.user_id is not null
  from private.app_users as u
  left join private.app_admins as a on a.user_id = u.user_id
  where u.user_id = auth.uid();
end;

alter function private.get_my_account() owner to atoyomin_account_reader;
revoke create on schema private from atoyomin_account_reader;
revoke all on function private.get_my_account() from public, anon, authenticated, service_role;
grant usage on schema private to authenticated;
grant execute on function private.get_my_account() to authenticated;

create function public.get_my_account()
returns table (display_name text, is_admin boolean)
language sql stable security invoker
set search_path = ''
begin atomic
  select * from private.get_my_account();
end;

revoke all on function public.get_my_account() from public, anon, authenticated, service_role;
grant execute on function public.get_my_account() to authenticated;
