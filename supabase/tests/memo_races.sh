#!/usr/bin/env bash
# 使い捨てのローカルDBでのみ実行する。外部接続と既存データ上の試験を拒否する。
set -euo pipefail
if [[ ${ATOYOMIN_DISPOSABLE_DB:-} != 1 || ${PGHOST:-} != /tmp || ${PGPORT:-} != 55500 ]]; then
  echo 'ATOYOMIN_DISPOSABLE_DB=1 PGHOST=/tmp PGPORT=55500 の隔離DBだけを使用できます。' >&2
  exit 1
fi
run_sql() { "${PSQL_BIN:-psql}" -XqAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
[[ $(run_sql -c 'select not exists(select from auth.users) and not exists(select from public.articles)') == t ]]
race() {
  local first=$1 second=$2 expected=$3 blocked=f output
  coproc OWNER { run_sql; }
  local writer=${OWNER[1]} reader=${OWNER[0]} pid=$OWNER_PID
  echo "begin; $first; select 'waiting';" >&"$writer"
  read -rt 5 -u "$reader" output
  [[ "$output" == t ]]
  read -rt 5 -u "$reader" output
  [[ "$output" == waiting ]]
  coproc WAITER { PGAPPNAME=memo_waiter run_sql -c "set statement_timeout='15s'; $second"; }
  local result waiter=$WAITER_PID
  exec {result}<&"${WAITER[0]}"
  for _ in {1..100}; do
    blocked=$(run_sql -c "select exists(select from pg_stat_activity where application_name='memo_waiter' and cardinality(pg_blocking_pids(pid))>0)")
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
user_id=99000000-0000-4000-8000-000000000001
article_id=99000000-0000-4000-8000-000000000011
user="set role authenticated; set request.jwt.claim.sub='$user_id';"
run_sql <<SQL
insert into auth.users(id) values ('$user_id');
insert into private.app_users(user_id,display_name) values ('$user_id','メモ並行試験');
insert into private.line_links(user_id,line_user_id) values ('$user_id','memo-race');
insert into public.articles(id,line_user_id,link_id,url,webhook_event_id)
select '$article_id','memo-race',id,'https://example.org','memo-race' from private.line_links;
create function public.memo_expect_denied(p_delete boolean) returns boolean language plpgsql security invoker as \$\$
begin
  if p_delete then perform public.delete_my_article_memo('$article_id','1');
  else perform public.save_my_article_memo('$article_id','1','拒否');end if;
  return false;
exception when insufficient_privilege then return true;
end \$\$;
SQL
scenario=同時追加
race "$user select public.save_my_article_memo('$article_id','0','先行')->>'status'='ok'" \
  "$user select public.save_my_article_memo('$article_id','0','後続')->>'status'='conflict'" t
scenario=同時編集
race "$user select public.save_my_article_memo('$article_id','1','編集')->>'status'='ok'" \
  "$user select public.save_my_article_memo('$article_id','1','古い編集')->>'status'='conflict'" t
scenario=削除と古い保存
race "$user select public.delete_my_article_memo('$article_id','2')->>'status'='ok'" \
  "$user select public.save_my_article_memo('$article_id','2','復活')->>'status'='conflict'" t
scenario=同時削除
run_sql -c "$user select public.save_my_article_memo('$article_id','3','再追加')" >/dev/null
race "$user select public.delete_my_article_memo('$article_id','4')->>'status'='ok'" \
  "$user select public.delete_my_article_memo('$article_id','4')->>'status'='conflict'" t
# 両順序・両操作を、新規紐付けと新規記事で独立に試す。
for operation in save delete; do
  for order in unlink-first write-first; do
    run_sql -c "update private.line_links set unlinked_at=clock_timestamp() where unlinked_at is null;" >/dev/null
    link=$(run_sql -c "insert into private.line_links(user_id,line_user_id) values ('$user_id','memo-race') returning id")
    article_id=$(run_sql -c "insert into public.articles(line_user_id,link_id,url,webhook_event_id) values ('memo-race','$link','https://example.org','$operation-$order') returning id")
    run_sql -c "$user select public.save_my_article_memo('$article_id','0','元本文')" >/dev/null
    write="public.${operation}_my_article_memo('$article_id','1'"
    [[ "$operation" == save ]] && write+=",'変更'"
    write+=")"
    scenario="$operation・$order"
    if [[ "$order" == unlink-first ]]; then
      # ロック待機後に認可を取り直すため、他の記事IDを固定したヘルパーを使わない。
      run_sql -c "create or replace function public.memo_expect_denied(p_delete boolean) returns boolean language plpgsql security invoker as \$\$ begin perform $write; return false; exception when insufficient_privilege then return true; end \$\$;" >/dev/null
      race "$user select public.unlink_my_line('$link')" "$user select public.memo_expect_denied(false)" t
    else
      race "$user select $write->>'status'='ok'" "$user select public.unlink_my_line('$link')" t
    fi
  done
done
run_sql <<SQL
 drop function public.memo_expect_denied(boolean);
 delete from private.article_memos;
 delete from public.articles;
 delete from private.line_links;
 delete from private.app_users;
 delete from auth.users;
SQL
