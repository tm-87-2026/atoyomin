#!/usr/bin/env bash
# 外部ネットワークを切った使い捨てのSupabase PostgreSQL内で実行する。
set -euo pipefail

if [[ ! -f /.dockerenv || -e /sys/class/net/eth0 ]]; then
  echo '隔離テスト用コンテナでのみ実行できます。' >&2
  exit 1
fi

run_sql() {
  psql -h /var/run/postgresql -XqAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"
}

assert_sql() {
  if [[ "$(run_sql -c "$1")" != "$2" ]]; then
    echo "想定外の結果 ($scenario)" >&2
    exit 1
  fi
}

# 先行側をコミット直前で止め、後続側が実際にロック待ちになったことを確認する。
race() {
  local first=$1 second=$2 expected=$3 blocked=f output
  coproc OWNER { run_sql; }
  local writer=${OWNER[1]} reader=${OWNER[0]} pid=$OWNER_PID
  echo "begin; $first; select 'waiting';" >&"$writer"
  read -rt 5 -u "$reader" output
  [[ "$output" == t ]]
  read -rt 5 -u "$reader" output
  [[ "$output" == waiting ]]
  coproc WAITER { PGAPPNAME=link_waiter run_sql -c "set statement_timeout='15s'; $second"; }
  local result waiter=$WAITER_PID
  # 後続側が読み取り前に終了するとBashがcoprocの元の記述子を閉じるため、複製しておく。
  exec {result}<&"${WAITER[0]}"
  for _ in {1..100}; do
    blocked=$(run_sql -c "select exists(select from pg_stat_activity where
      application_name='link_waiter' and cardinality(pg_blocking_pids(pid))>0)")
    [[ "$blocked" == t ]] && break
    sleep 0.03
  done
  [[ "$blocked" == t ]]
  echo 'commit;' >&"$writer"
  exec {writer}>&-
  wait "$pid"
  read -rt 5 -u "$result" output
  exec {result}<&-
  wait "$waiter"
  [[ "$output" == "$expected" ]]
  echo "成功: $scenario"
}

scenario=初期状態
assert_sql 'select not exists(select from auth.users) and not exists(select from public.articles)' t
user_id=00000000-0000-4000-8000-000000000001
other_id=00000000-0000-4000-8000-000000000002
admin_id=00000000-0000-4000-8000-000000000003
user="set role authenticated; set request.jwt.claim.sub='$user_id';"
admin="set role authenticated; set request.jwt.claim.sub='$admin_id';"
server='set role service_role;'
run_sql <<SQL
insert into auth.users (id) values ('$user_id'), ('$other_id'), ('$admin_id');
insert into private.app_users (user_id, display_name)
select id, '架空' || right(id::text,1) from auth.users;
insert into private.app_admins values ('$admin_id');
insert into private.link_attempts
(user_id,attempt_id,code_hash,line_user_id,nonce_hash,state,expires_at)
select id,gen_random_uuid(),sha256(convert_to(display_name,'utf8')),'sender',
  sha256(convert_to('nonce'||right(id::text,1),'utf8')),'pending',clock_timestamp()+interval '10 minutes'
from (select user_id as id,display_name from private.app_users where user_id <> '$admin_id') as u;
SQL

scenario=同じ送信者の同時成立
race "$server select public.finish_line_link('one','sender','nonce1',true)" \
     "$server select public.finish_line_link('two','sender','nonce2',true)" f
assert_sql "select count(*) from private.line_links where user_id='$user_id' and unlinked_at is null" 1
link=$(run_sql -c 'select id from private.line_links where unlinked_at is null')

scenario=本人と管理者の同時解除
race "$user select public.unlink_my_line('$link')" \
     "$admin select public.admin_unlink_line('$user_id','$link')" f
assert_sql 'select count(*) from private.line_links where unlinked_at is null' 0

new_link() {
  run_sql -c "insert into private.line_links (user_id,line_user_id)
    values ('$user_id','sender') returning id"
}

scenario=管理者権限の解除が先に確定
link=$(new_link)
# 権限エラーだけを成功とみなす。
run_sql <<'SQL'
create function public.expect_denied(uid uuid, lid uuid)
returns boolean language plpgsql security invoker as $$
begin
  perform public.admin_unlink_line(uid,lid);
  return false;
exception when insufficient_privilege then return true;
end;
$$;
SQL
race "delete from private.app_admins where user_id='$admin_id' returning true" \
     "$admin select public.expect_denied('$user_id','$link')" t
assert_sql "select unlinked_at is null from private.line_links where id='$link'" t
run_sql -c "drop function public.expect_denied(uuid,uuid); insert into private.app_admins values ('$admin_id')"

for actor in 本人 管理者; do
  if [[ "$actor" == 本人 ]]; then
    unlink="$user select public.unlink_my_line"
  else
    unlink="$admin select public.admin_unlink_line"
  fi
  for order in 解除先行 保存先行; do
    scenario="$actor・$order"
    if [[ "$actor" == 本人 ]]; then
      operation="$unlink('$link')"
    else
      operation="$unlink('$user_id','$link')"
    fi
    save="$server select public.save_article('$scenario','sender','https://example.org',null,clock_timestamp())"
    if [[ "$order" == 解除先行 ]]; then
      race "$operation" "$save" t
      assert_sql "select link_id is null from public.articles where webhook_event_id='$scenario'" t
    else
      race "$save" "$operation" t
      assert_sql "select link_id='$link' from public.articles where webhook_event_id='$scenario'" t
    fi
    link=$(new_link)
    assert_sql "$user select public.list_my_articles(1,false)->>'total'" 0
  done
done
