begin;

create function pg_temp.check_result(label text, ok boolean)
returns void language plpgsql as $$
begin
  if ok is not true then raise exception '検証失敗: %', label; end if;
end;
$$;

create function pg_temp.check_error(statement text, expected_state text)
returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'エラーが発生しませんでした: %', statement;
exception when others then
  if sqlstate <> expected_state then raise; end if;
end;
$$;

insert into auth.users (id)
select ('10000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 3) n;
insert into private.app_users (user_id, display_name)
select id, '検索テスト' || right(id::text,1) from auth.users where id::text like '10000000-%';
insert into private.app_admins values ('10000000-0000-4000-8000-000000000002');
insert into private.line_links (id,user_id,line_user_id,linked_at,unlinked_at) values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','sender','2026-01-01',null),
  ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','other','2026-01-01',null),
  ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','sender','2025-01-01','2025-12-31');

insert into public.articles (id,url,title,created_at,line_user_id,webhook_event_id,link_id)
select ('30000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
  case n when 2 then 'https://example.org/tArGeT' else 'https://example.org/' || n end,
  case
    when n=2 then null
    when n in (3,6) then 'Plain'
    when n=5 then 'Target literal %_' || chr(92)
    when n=7 then 'Target literal XYA'
    when n<=23 or n>=45 then 'Target ' || n
    else 'Excluded ' || n
  end,
  case n
    when 1 then '2026-01-31 23:59:59.999999Z'
    when 2 then '2026-02-01 00:00:00Z'
    when 3 then '2026-02-01 12:00:00Z'
    when 4 then '2026-02-01 23:59:59.999999Z'
    when 5 then '2026-02-02 00:00:00Z'
    else case when n=7 then '2026-02-03 23:59:59.999999Z' when n>=24 then '2026-02-04 00:00:00Z' else '2026-02-03 00:00:00Z' end
  end::timestamptz,
  case n when 45 then 'other' else 'sender' end,
  'search-' || n,
  case n
    when 45 then '20000000-0000-4000-8000-000000000002'
    when 46 then '20000000-0000-4000-8000-000000000003'
    when 47 then null
    else '20000000-0000-4000-8000-000000000001'
  end::uuid
from generate_series(1,47) n;
-- 同時刻をまたいで20件ずつ取得し、両方向でID順が安定することを確認する。
insert into public.articles (id,url,title,created_at,line_user_id,webhook_event_id,link_id)
values ('30000000-0000-4000-8000-000000000048','https://example.org/48','Target 48','2026-02-03Z','sender','search-48','20000000-0000-4000-8000-000000000001'),
       ('30000000-0000-4000-8000-000000000049','https://example.org/49','Target 49','2026-02-03Z','sender','search-49','20000000-0000-4000-8000-000000000001'),
       ('30000000-0000-4000-8000-000000000050','https://example.org/50','Target 50','2026-02-03Z','sender','search-50','20000000-0000-4000-8000-000000000001'),
       ('30000000-0000-4000-8000-000000000051','https://example.org/51','Target 51','2026-02-03Z','sender','search-51','20000000-0000-4000-8000-000000000001');

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select pg_temp.check_result('空白の正規化と一覧互換',
  public.search_my_articles(1,false,U&' \0009\00A0\3000') = public.list_my_articles(1,false));
select pg_temp.check_result('フィルタ前の1ページには一致なし',
  public.list_my_articles(1,false)->>'total'='48' and
  not exists (select from jsonb_array_elements(public.list_my_articles(1,false)->'items') r where r->>'title' like '%Target%'));
select pg_temp.check_result('大小文字・空白・タイトルのみ・URLのみ（タイトルなし）・全ページの件数',
  public.search_my_articles(1,true,U&' \0009tArGeT\00A0\3000')->>'total'='25' and
  public.search_my_articles(1,true,'target')#>>'{items,0,title}'='Target 1' and
  public.search_my_articles(1,true,'target')#>'{items,1,title}'='null'::jsonb and
  public.search_my_articles(1,true,'target')#>>'{items,1,url}'='https://example.org/tArGeT');
select pg_temp.check_result('一致なし',
  public.search_my_articles(1,true,'missing') = '{"items":[],"total":0}'::jsonb);
select pg_temp.check_result('記号を個別に文字どおり照合', bool_and(
  public.search_my_articles(1,true,query)->>'total'='1' and
  public.search_my_articles(1,true,query)#>>'{items,0,title}'='Target literal %_' || chr(92)
)) from (values ('%'),('_'),(chr(92))) as inputs(query);
select pg_temp.check_result('下限のみ・境界を含む',
  public.search_my_articles(1,true,p_from=>'2026-02-01Z')->>'total'='47' and
  public.search_my_articles(1,true,p_from=>'2026-02-01Z')#>>'{items,0,url}'='https://example.org/tArGeT');
select pg_temp.check_result('上限のみ・境界を除く',
  public.search_my_articles(1,false,p_until=>'2026-02-02Z')->>'total'='4' and
  public.search_my_articles(1,false,p_until=>'2026-02-02Z')#>>'{items,0,title}'='Target 4');
select pg_temp.check_result('両端・文字列との積集合',
  public.search_my_articles(1,true,p_from=>'2026-02-01Z',p_until=>'2026-02-02Z')->>'total'='3' and
  public.search_my_articles(1,true,'target','2026-02-01Z','2026-02-02Z')->>'total'='2' and
  public.search_my_articles(1,true,'target','2026-02-01Z','2026-02-02Z')#>>'{items,1,title}'='Target 4');
select pg_temp.check_result('同時刻のページ境界・昇順',
  jsonb_array_length(public.search_my_articles(1,true,'target')->'items')=20 and
  public.search_my_articles(1,true,'target')#>>'{items,19,title}'='Target 23' and
  public.search_my_articles(2,true,'target')#>>'{items,0,title}'='Target 48' and
  public.search_my_articles(2,true,'target')->>'total'='25');
select pg_temp.check_result('同時刻のページ境界・降順',
  public.search_my_articles(1,false,'target')#>>'{items,0,title}'='Target literal XYA' and
  public.search_my_articles(1,false,'target')#>>'{items,1,title}'='Target 8' and
  public.search_my_articles(1,false,'target')#>>'{items,19,title}'='Target 50' and
  public.search_my_articles(2,false,'target')#>>'{items,0,title}'='Target 51');
select pg_temp.check_result('範囲外ページでも一致件数を返す',
  public.search_my_articles(2147483647,true,'target') = '{"items":[],"total":25}'::jsonb);
select pg_temp.check_error(statement,'22023') from (values
  ('select public.search_my_articles(0,true)'),
  ('select public.search_my_articles(null,true)'),
  ('select public.search_my_articles(1,null)'),
  ($q$select public.search_my_articles(1,true,null,'2026-02-02Z','2026-02-01Z')$q$),
  ($q$select public.search_my_articles(1,true,null,'2026-02-01Z','2026-02-01Z')$q$)
) as invalid(statement);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select pg_temp.check_result('管理者も検索結果と件数は本人分のみ',
  public.search_my_articles(1,false,'target')->>'total'='1' and
  public.search_my_articles(1,false,'target')#>>'{items,0,title}'='Target 45');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select pg_temp.check_error('select public.search_my_articles(1,false)','42501');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select pg_temp.check_result('本人解除', public.unlink_my_line('20000000-0000-4000-8000-000000000001'));
select pg_temp.check_error('select public.search_my_articles(1,false)','42501');

reset role;
insert into private.line_links (id,user_id,line_user_id)
values ('20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','sender');
set local role authenticated;
select pg_temp.check_result('再紐付けで以前の紐付けと紐付け前の結果・件数が戻らない',
  public.search_my_articles(1,false,'target')='{"items":[],"total":0}'::jsonb);
set local role service_role;
select pg_temp.check_result('再紐付け後の保存',
  public.save_article('new-search','sender','https://example.org/new','New target',clock_timestamp()));
select pg_temp.check_error('select public.search_my_articles(1,false)','42501');
select pg_temp.check_error('select private.search_my_articles(1,false)','42501');
set local role authenticated;
select pg_temp.check_result('再紐付け後に保存した本人の記事のみ',
  public.search_my_articles(1,false,'target')->>'total'='1' and
  public.search_my_articles(1,false,'target')#>>'{items,0,title}'='New target');
select pg_temp.check_error('select count(*) from public.articles','42501');
set local role anon;
select pg_temp.check_error('select public.search_my_articles(1,false)','42501');
select pg_temp.check_error('select private.search_my_articles(1,false)','42501');
select pg_temp.check_error('select count(*) from public.articles','42501');
rollback;
