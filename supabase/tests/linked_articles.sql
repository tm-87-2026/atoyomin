begin;
-- RLSが一部の行を隠していても、表や個別列に直接の権限が付いた時点で検出する。
do $$
declare
  relation regclass;
  client_role name;
begin
  foreach relation in array array[
    'public.articles', 'private.app_users', 'private.app_admins',
    'private.line_links', 'private.link_attempts', 'private.link_events'
  ]::regclass[] loop
    if not (select relrowsecurity from pg_class where oid = relation) then
      raise exception '% のRLSが無効です', relation;
    end if;
    foreach client_role in array array['anon', 'authenticated'] loop
      if has_any_column_privilege(client_role, relation, 'SELECT, INSERT, UPDATE, REFERENCES')
        or has_table_privilege(client_role, relation, 'DELETE, TRUNCATE, TRIGGER') then
        raise exception '% に % の直接操作権限があります', client_role, relation;
      end if;
    end loop;
  end loop;
end;
$$;

create function pg_temp.denied(statement text)
returns void language plpgsql as $$
begin
  execute statement;
  raise exception '拒否されませんでした: %', statement;
exception when insufficient_privilege then null;
end;
$$;

insert into auth.users (id)
select ('00000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 2) n;
insert into private.app_users (user_id, display_name)
select id, '利用者' || right(id::text, 1) from auth.users;
insert into private.app_admins select user_id from private.app_users;
create function pg_temp.check_result(ok boolean)
returns void language plpgsql as $$
begin
  if ok is not true then raise exception '検証失敗'; end if;
end;
$$;

set local role service_role;
select pg_temp.check_result(public.save_article('before','sender','https://example.org',null,clock_timestamp()));
reset role;
insert into private.line_links (user_id,line_user_id)
values ('00000000-0000-4000-8000-000000000001','sender')
returning id, linked_at \gset
insert into private.line_links (user_id,line_user_id)
values ('00000000-0000-4000-8000-000000000002','other')
returning id as other_link, user_id as other_user \gset

set local role service_role;
select pg_temp.check_result(not public.save_article('before','sender','https://example.org',null,clock_timestamp()));
select pg_temp.check_result(public.save_article('unknown','sender','https://example.org',null,null));
select pg_temp.check_result(public.save_article('same','sender','https://example.org',null,:'linked_at'));
select pg_temp.check_result(public.save_article('late','sender','https://example.org',null,
  :'linked_at'::timestamptz - interval '1 millisecond'));
select pg_temp.check_result(public.save_article('other','other','https://example.net','別人',clock_timestamp()));
select pg_temp.check_result(public.save_article('event'||n,'sender','https://example.org',null,clock_timestamp()))
from generate_series(1,21) n;
reset role;
select pg_temp.check_result(count(*)=4) from public.articles where link_id is null;
select pg_temp.check_result(count(*)=21) from public.articles where link_id=:'id';
-- 同時刻がある場合でもページ間の順序を固定する。
update public.articles set created_at='2026-12-01'::date + (right(webhook_event_id,1)::int * interval '1 second')
where link_id=:'id';
select id as earliest from public.articles where link_id=:'id' order by created_at,id limit 1 \gset
select id as newest from public.articles where link_id=:'id' order by created_at desc,id limit 1 \gset
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_result(public.list_my_articles(1,false)->>'total'='21');
select pg_temp.check_result(jsonb_array_length(public.list_my_articles(1,false)->'items')=20);
select pg_temp.check_result(jsonb_array_length(public.list_my_articles(2,false)->'items')=1);
select pg_temp.check_result(public.list_my_articles(3,false)->>'total'='21');
select pg_temp.check_result(public.list_my_articles(1,true)#>>'{items,0,id}'=:'earliest');
select pg_temp.check_result(public.list_my_articles(1,false)#>>'{items,0,id}'=:'newest');
select pg_temp.check_result((public.list_my_articles(1,false)#>'{items,0}')
  - array['id','title','created_at','url'] = '{}'::jsonb);

do $$
begin
  begin
    perform public.list_my_articles(0,false);
    raise exception '不正なページ番号が許可されました';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.save_article(null,null,null,null,null);
    raise exception '保存関数を直接実行できました';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.articles;
    raise exception '記事表を直接読めました';
  exception when insufficient_privilege then null;
  end;
end;
$$;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select pg_temp.check_result(public.list_my_articles(1,false)->>'total'='1');
select pg_temp.check_result(public.list_my_articles(1,false)#>>'{items,0,title}'='別人');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_result(public.unlink_my_line(:'id'));
do $$
begin
  perform public.list_my_articles(1,false);
  raise exception '解除後に一覧を取得できました';
exception when insufficient_privilege then null;
end;
$$;
reset role;
insert into private.line_links (user_id,line_user_id)
values ('00000000-0000-4000-8000-000000000001','sender') returning id as new_id \gset
set local role authenticated;
select pg_temp.check_result(not public.unlink_my_line(:'id'));
select pg_temp.check_result(not public.admin_unlink_line(auth.uid(),:'id'));
select pg_temp.check_result((select link_id from public.get_my_account())=:'new_id');
select pg_temp.check_result(public.list_my_articles(1,false)='{"items":[],"total":0}'::jsonb);
set local role service_role;
select pg_temp.check_result(not public.save_article('event1','sender','https://example.org',null,clock_timestamp()));
select pg_temp.check_result(public.save_article('event22','sender','https://example.org',null,clock_timestamp()));
set local role authenticated;
select pg_temp.check_result(public.list_my_articles(1,false)->>'total'='1');
-- 未紐付けの管理者が他人の紐付けを解除する。管理者自身にも記事や件数を返さない。
select pg_temp.check_result(public.unlink_my_line(:'new_id'));
select pg_temp.denied('select public.list_my_articles(1,false)');
select pg_temp.check_result(public.admin_unlink_line(:'other_user', :'other_link'));
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select pg_temp.denied('select public.list_my_articles(1,false)');

-- 同じ相手との再紐付けでは過去の件数も復活せず、新規の記事だけを取得できる。
reset role;
insert into private.line_links (user_id,line_user_id)
values (:'other_user','other') returning id as relinked \gset
insert into private.line_links (user_id,line_user_id)
values ('00000000-0000-4000-8000-000000000001','sender')
returning id as admin_link, user_id as admin_user \gset
set local role authenticated;
select pg_temp.check_result(public.list_my_articles(1,true)='{"items":[],"total":0}'::jsonb);
set local role service_role;
select pg_temp.check_result(public.save_article('admin','sender','https://example.org','管理者',clock_timestamp()));
select pg_temp.check_result(public.save_article('new-other','other','https://example.net','再成立後',clock_timestamp()));
set local role authenticated;
select pg_temp.check_result(not public.admin_unlink_line(:'other_user', :'other_link'));
select pg_temp.check_result(public.list_line_accounts(1)->>'total'='2');

-- 同じ接続・本人IDで管理権限だけを外し、一般利用者の操作範囲を確認する。
reset role;
delete from private.app_admins where user_id=:'other_user';
set local role authenticated;
select pg_temp.check_result((select not is_admin from public.get_my_account()));
select pg_temp.denied('select public.list_line_accounts(1)');
select pg_temp.denied(format('select public.admin_unlink_line(%L,%L)', :'admin_user', :'admin_link'));
select pg_temp.check_result(not public.unlink_my_line(:'admin_link'));
select pg_temp.denied('insert into private.app_admins values (auth.uid())');
select pg_temp.denied('update public.articles set link_id=null');
select pg_temp.check_result(public.list_my_articles(1,false)->>'total'='1');
select pg_temp.check_result(jsonb_array_length(public.list_my_articles(1,false)->'items')=1);
select pg_temp.check_result(public.list_my_articles(1,false)#>>'{items,0,title}'='再成立後');
select pg_temp.check_result(public.unlink_my_line(:'relinked'));
select pg_temp.denied('select public.list_my_articles(1,false)');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_result((select link_id from public.get_my_account())=:'admin_link');
select pg_temp.check_result(public.list_my_articles(1,false)->>'total'='1');
select pg_temp.check_result(public.list_my_articles(1,false)#>>'{items,0,title}'='管理者');
reset role;
select pg_temp.check_result(count(*)=21) from public.articles where link_id=:'id';
select pg_temp.check_result(count(*)=1) from public.articles where link_id=:'other_link';
select pg_temp.check_result(count(*)=1) from public.articles where link_id=:'relinked';
set local role anon;
select pg_temp.check_result(count(*)=1) from public.app_status;
select pg_temp.denied('select public.list_my_articles(1,false)');
select pg_temp.denied('select count(*) from public.articles');
select pg_temp.denied('select public.save_article(null,null,null,null,null)');
rollback;
