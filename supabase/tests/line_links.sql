-- DBのロールとJWTの本人IDだけを切り替え、クライアントが実行できる操作を検証する。
begin;
insert into auth.users (id)
select ('00000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 3) n;
insert into private.app_users (user_id, display_name)
select id, '利用者' || right(id::text, 1) from auth.users;
insert into private.app_admins values ('00000000-0000-4000-8000-000000000003');

create function pg_temp.check_result(ok boolean)
returns void language plpgsql as $$
begin
  if ok is not true then raise exception '検証失敗'; end if;
end;
$$;

create function pg_temp.denied(statement text)
returns void language plpgsql as $$
begin
  execute statement;
  raise exception '操作が拒否されませんでした';
exception when insufficient_privilege then null;
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_result(link_id is null) from public.get_my_account();
select * from public.start_line_link() \gset old_
select * from public.start_line_link() \gset
select pg_temp.check_result(length(:'start_code') >= 32 and :'start_code' <> :'old_start_code');
select pg_temp.denied('select * from private.line_links');
select pg_temp.denied('select * from private.link_attempts');
select pg_temp.denied('select public.claim_line_link(null,null,null)');
select pg_temp.denied('select public.set_line_token(null,null,null)');
select pg_temp.denied('select public.finish_line_link(null,null,null,null)');
select pg_temp.denied('select public.list_line_accounts(1)');
select pg_temp.denied('select public.admin_unlink_line(null,null)');

set local role service_role;
select pg_temp.check_result(public.claim_line_link('old', 'sender', :'old_start_code') is null);
select pg_temp.check_result(public.claim_line_link('claim', 'sender', :'start_code') = :'attempt_id');
select pg_temp.check_result(public.claim_line_link('again', 'other', :'start_code') is null);
select pg_temp.check_result(not public.set_line_token(:'attempt_id', 'other', repeat('a',64)));
select pg_temp.check_result(public.set_line_token(:'attempt_id', 'sender', repeat('a',64)));
select pg_temp.check_result(not public.set_line_token(:'attempt_id', 'sender', repeat('b',64)));

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select pg_temp.check_result(public.check_line_token(repeat('a',64)) is null);
select pg_temp.check_result(public.confirm_line_link(:'attempt_id',repeat('a',64)) is null);
select pg_temp.check_result(not public.cancel_line_link(:'attempt_id'));
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_result(public.check_line_token(repeat('a',64)) = :'attempt_id');
select public.confirm_line_link(:'attempt_id',repeat('a',64)) as nonce \gset
select pg_temp.check_result(octet_length(decode(:'nonce','base64')) = 32);
select pg_temp.check_result(public.confirm_line_link(:'attempt_id',repeat('a',64)) is null);
set local role service_role;
select pg_temp.check_result(not public.finish_line_link('wrong', 'other', :'nonce', true));
-- 試行を消費した後にDBで失敗した場合も、通知と試行の変更をまとめて取り消す。
reset role;
create function pg_temp.fail_link() returns trigger language plpgsql as $$
begin
  raise check_violation;
end;
$$;
create trigger fail_link before insert on private.line_links
for each row execute function pg_temp.fail_link();
set local role service_role;
create function pg_temp.try_link(nonce text) returns void language plpgsql as $$
begin
  perform public.finish_line_link('success', 'sender', nonce, true);
  raise exception '登録エラーを検知できませんでした';
exception when check_violation then null;
end;
$$;
select pg_temp.try_link(:'nonce');
reset role;
drop trigger fail_link on private.line_links;
set local role service_role;
select pg_temp.check_result(public.finish_line_link('success', 'sender', :'nonce', true));
select pg_temp.check_result(not public.finish_line_link('success', 'sender', :'nonce', true));
select pg_temp.check_result(not public.finish_line_link('retry', 'sender', :'nonce', true));

set local role authenticated;
select link_id from public.get_my_account() \gset
select pg_temp.check_result(public.line_link_status(:'attempt_id')='linked');
reset role;
do $$
begin
  begin
    insert into private.line_links(user_id,line_user_id)
    values ('00000000-0000-4000-8000-000000000001','someone');
    raise exception '同じ利用者を二重登録できました';
  exception when unique_violation then null;
  end;
  begin
    insert into private.line_links(user_id,line_user_id)
    values ('00000000-0000-4000-8000-000000000002','sender');
    raise exception '同じ送信者を二重登録できました';
  exception when unique_violation then null;
  end;
end;
$$;
set local role authenticated;
select pg_temp.check_result(not exists (select from public.start_line_link()));
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select pg_temp.check_result(not public.unlink_my_line(:'link_id'));
-- 本人用の公開関数に他人の利用者IDを追加しても、どちらの紐付けも変わらない。
savepoint extra_user_id;
reset role;
insert into private.line_links(user_id,line_user_id)
values ('00000000-0000-4000-8000-000000000002','other-sender');
select jsonb_agg(l order by id) as before_links from private.line_links l \gset
set local role authenticated;
do $$
begin
  perform public.unlink_my_line(
    p_user_id => '00000000-0000-4000-8000-000000000001'::uuid,
    p_link_id => (select link_id from public.get_my_account())
  );
  raise exception '本人用解除に利用者IDを指定できました';
exception when undefined_function then null;
end;
$$;
reset role;
select pg_temp.check_result(jsonb_agg(l order by id) = :'before_links'::jsonb)
from private.line_links l;
rollback to extra_user_id;
select pg_temp.check_result(public.line_link_status(:'attempt_id') is null);
select * from public.start_line_link() \gset other_
set local role service_role;
select pg_temp.check_result(public.claim_line_link('collision', 'sender', :'other_start_code') is null);
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';
select pg_temp.check_result((public.list_line_accounts(1)->>'total')::int = 3);
select pg_temp.check_result(not public.admin_unlink_line(auth.uid(), :'link_id'));
select pg_temp.check_result(public.admin_unlink_line('00000000-0000-4000-8000-000000000001', :'link_id'));

-- 失敗通知、中止と期限切れの後は成功通知を受け取っても成立させない。
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select * from public.start_line_link() \gset
set local role service_role;
select pg_temp.check_result(public.claim_line_link('claim2','sender',:'start_code') = :'attempt_id');
select pg_temp.check_result(public.set_line_token(:'attempt_id','sender',repeat('b',64)));
set local role authenticated;
select public.confirm_line_link(:'attempt_id',repeat('b',64)) as nonce \gset
set local role service_role;
select pg_temp.check_result(not public.finish_line_link('failed',null,:'nonce',false));
select pg_temp.check_result(not public.finish_line_link('late','sender',:'nonce',true));
set local role authenticated;
select pg_temp.check_result(public.line_link_status(:'attempt_id') = 'failed');
select * from public.start_line_link() \gset
select pg_temp.check_result(public.cancel_line_link(:'attempt_id'));
set local role service_role;
select pg_temp.check_result(public.claim_line_link('cancelled','sender',:'start_code') is null);
set local role authenticated;
select * from public.start_line_link() \gset
reset role;
update private.link_attempts set expires_at = clock_timestamp() where attempt_id = :'attempt_id';
set local role authenticated;
select pg_temp.check_result(public.line_link_status(:'attempt_id')='expired');
set local role service_role;
select pg_temp.check_result(public.claim_line_link('expired','sender',:'start_code') is null);

-- 続行後に中止した場合、発行済みのnonceで成功通知が届いても成立しない。
set local role authenticated;
select * from public.start_line_link() \gset
set local role service_role;
select pg_temp.check_result(public.claim_line_link('claim3','sender',:'start_code') = :'attempt_id');
select pg_temp.check_result(public.set_line_token(:'attempt_id','sender',repeat('c',64)));
set local role authenticated;
select public.confirm_line_link(:'attempt_id',repeat('c',64)) as nonce \gset
select pg_temp.check_result(public.line_link_status(:'attempt_id')='pending');
select pg_temp.check_result(public.cancel_line_link(:'attempt_id'));
set local role service_role;
select pg_temp.check_result(not public.finish_line_link('late-cancelled','sender',:'nonce',true));
set local role authenticated;
select pg_temp.check_result(public.line_link_status(:'attempt_id')='cancelled');
select pg_temp.check_result((select link_id is null from public.get_my_account()));

-- 発行後に期限を過ぎたnonceも、正しい送信者からの成功通知に使えない。
select * from public.start_line_link() \gset
set local role service_role;
select pg_temp.check_result(public.claim_line_link('claim4','sender',:'start_code') = :'attempt_id');
select pg_temp.check_result(public.set_line_token(:'attempt_id','sender',repeat('d',64)));
set local role authenticated;
select public.confirm_line_link(:'attempt_id',repeat('d',64)) as nonce \gset
select pg_temp.check_result(public.line_link_status(:'attempt_id')='pending');
reset role;
update private.link_attempts set expires_at = clock_timestamp() where attempt_id = :'attempt_id';
set local role service_role;
select pg_temp.check_result(not public.finish_line_link('late-expired','sender',:'nonce',true));
set local role authenticated;
select pg_temp.check_result(public.line_link_status(:'attempt_id')='expired');
select pg_temp.check_result((select link_id is null from public.get_my_account()));

reset role;
insert into auth.users(id) select gen_random_uuid() from generate_series(1,18);
insert into private.app_users(user_id,display_name)
select id, '追加' || row_number() over () from auth.users
where id not in (select user_id from private.app_users);
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';
select pg_temp.check_result(jsonb_array_length(public.list_line_accounts(1)->'items')=20);
select pg_temp.check_result(jsonb_array_length(public.list_line_accounts(2)->'items')=1);
select pg_temp.check_result((public.list_line_accounts(1)#>'{items,0}')
  - array['user_id','display_name','link_id'] = '{}'::jsonb);

set local role anon;
select pg_temp.denied('select public.start_line_link()');
select pg_temp.denied('select public.unlink_my_line(null)');
select pg_temp.denied('select public.admin_unlink_line(null,null)');
select pg_temp.denied('select public.list_line_accounts(1)');
rollback;
