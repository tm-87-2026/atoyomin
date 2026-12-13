-- 隔離した開発用DBでのみ実行する。途中失敗時も接続終了時に変更を破棄する。
begin;

create function pg_temp.expect_error(statement text, expected text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected then return; end if;
    raise;
  end;
  raise exception '期待したエラー % が発生しませんでした', expected;
end;
$$;

-- 4人目はAuthだけに登録し、台帳にない利用者を再現する。
insert into auth.users (id)
select ('00000000-0000-4000-8000-00000000000' || n)::uuid
from generate_series(1, 4) as n;

insert into private.app_users (user_id, display_name)
values
  ('00000000-0000-4000-8000-000000000001', '利用者A'),
  ('00000000-0000-4000-8000-000000000002', '利用者B'),
  ('00000000-0000-4000-8000-000000000003', '利用者C');

select pg_temp.expect_error(
  $$insert into private.app_users values ('00000000-0000-4000-8000-000000000004', '利用者A')$$, '23505');
select pg_temp.expect_error(
  $$insert into private.app_users values ('00000000-0000-4000-8000-000000000004', '  ')$$, '23514');
select pg_temp.expect_error(
  $$insert into private.app_users values ('00000000-0000-4000-8000-000000000005', '利用者E')$$, '23503');
select pg_temp.expect_error(
  $$insert into private.app_admins values ('00000000-0000-4000-8000-000000000004')$$, '23503');

create function pg_temp.check_account(expected_name text, expected_admin boolean)
returns void language plpgsql as $$
declare
  account record;
begin
  select * into strict account from public.get_my_account();
  if account.display_name is distinct from expected_name
    or account.is_admin is distinct from expected_admin then
    raise exception '本人情報または管理権限が一致しません';
  end if;
end;
$$;

set local role anon;
select pg_temp.expect_error('select * from public.get_my_account()', '42501');
select pg_temp.expect_error('select * from private.app_users', '42501');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000004';
do $$
begin
  if exists (select from public.get_my_account()) then
    raise exception '台帳にない利用者に本人情報が返りました';
  end if;
end;
$$;

set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_account('利用者A', false);
select pg_temp.expect_error('select * from private.app_users', '42501');
select pg_temp.expect_error('select * from private.app_admins', '42501');
select pg_temp.expect_error('insert into private.app_admins values (auth.uid())', '42501');
select pg_temp.expect_error($$update private.app_users set display_name = '変更'$$, '42501');

reset role;
insert into private.app_admins (user_id) values ('00000000-0000-4000-8000-000000000001');
insert into private.app_admins (user_id) values ('00000000-0000-4000-8000-000000000002');
insert into private.app_admins (user_id) values ('00000000-0000-4000-8000-000000000003');
select pg_temp.expect_error(
  $$insert into private.app_admins values ('00000000-0000-4000-8000-000000000001')$$, '23505');
set local role authenticated;
select pg_temp.check_account('利用者A', true);
select pg_temp.expect_error('delete from private.app_admins', '42501');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select pg_temp.check_account('利用者B', true);
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';
select pg_temp.check_account('利用者C', true);

reset role;
delete from private.app_admins where user_id = '00000000-0000-4000-8000-000000000003';
set local role authenticated;
select pg_temp.check_account('利用者C', false);

reset role;
insert into private.app_admins (user_id) values ('00000000-0000-4000-8000-000000000003');
set local role authenticated;
select pg_temp.check_account('利用者C', true);

-- 対象者だけを変更する。先に再付与した人に影響しないことも調べる。
reset role;
delete from private.app_admins where user_id = '00000000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.check_account('利用者C', true);
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select pg_temp.check_account('利用者B', false);
reset role;
insert into private.app_admins (user_id) values ('00000000-0000-4000-8000-000000000002');
set local role authenticated;
select pg_temp.check_account('利用者B', true);

reset role;
delete from private.app_admins where user_id = '00000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.check_account('利用者B', true);
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_account('利用者A', false);
reset role;
insert into private.app_admins (user_id) values ('00000000-0000-4000-8000-000000000001');
set local role authenticated;
select pg_temp.check_account('利用者A', true);

rollback;
