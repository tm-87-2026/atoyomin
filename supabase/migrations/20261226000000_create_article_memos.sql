-- NULL本文は削除記録。版を残し、削除前の遅延要求による復活を防ぐ。
create table private.article_memos (
  article_id uuid primary key references public.articles(id),
  user_id uuid not null references private.app_users(user_id),
  body text check (body is null or length(btrim(body, E' \t\n\r\f' || chr(11) || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) > 0),
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default clock_timestamp()
);
alter table private.article_memos enable row level security;
revoke all on private.article_memos from public, anon, authenticated, service_role;
create role atoyomin_memo_writer nologin noinherit;
grant atoyomin_memo_writer to postgres;
grant usage, create on schema private to atoyomin_memo_writer;
grant usage on schema public to atoyomin_memo_writer;
grant select on private.app_users, private.line_links to atoyomin_memo_writer;
grant select(id,link_id,line_user_id) on public.articles to atoyomin_memo_writer;
grant select, insert on private.article_memos to atoyomin_memo_writer;
grant update(body,revision,updated_at) on private.article_memos to atoyomin_memo_writer;
create policy "メモ本人の台帳確認" on private.app_users for select to atoyomin_memo_writer using (user_id=auth.uid());
create policy "メモ本人の有効な紐付け確認" on private.line_links for select to atoyomin_memo_writer using (user_id=auth.uid() and unlinked_at is null);
create policy "メモ本人の記事確認" on public.articles for select to atoyomin_memo_writer using (
  link_id in (select id from private.line_links where user_id=auth.uid() and unlinked_at is null)
);
create policy "本人の現在の記事メモを参照" on private.article_memos for select to atoyomin_memo_writer using (
  user_id=auth.uid() and exists(select from private.app_users where user_id=auth.uid())
  and article_id in (select id from public.articles)
);
create policy "本人の現在の記事メモを追加" on private.article_memos for insert to atoyomin_memo_writer with check (
  user_id=auth.uid() and exists(select from private.app_users where user_id=auth.uid())
  and article_id in (select id from public.articles)
);
create policy "本人の現在の記事メモを更新" on private.article_memos for update to atoyomin_memo_writer using (
  user_id=auth.uid() and exists(select from private.app_users where user_id=auth.uid())
  and article_id in (select id from public.articles)
) with check (
  user_id=auth.uid() and exists(select from private.app_users where user_id=auth.uid())
  and article_id in (select id from public.articles)
);

create function private.memo_actor_id() returns uuid language sql stable security invoker set search_path='' return auth.uid();
revoke all on function private.memo_actor_id() from public,anon,authenticated,service_role;
grant execute on function private.memo_actor_id() to atoyomin_memo_writer;

create function private.get_my_article_memo(p_article_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare memo private.article_memos;
begin
  if not exists(select from private.app_users where user_id=private.memo_actor_id())
    or not exists(select from public.articles where id=p_article_id) then raise insufficient_privilege; end if;
  select * into memo from private.article_memos where article_id=p_article_id;
  return jsonb_build_object('status','ok','body',memo.body,'revision',coalesce(memo.revision,0)::text);
end $$;

-- 送信者→記事の順にロックし、解除との順序を確定してから認可を取り直す。
create function private.write_my_article_memo(p_article_id uuid,p_expected_revision text,p_body text,p_delete boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare sender text; memo private.article_memos; expected bigint;
begin
  if p_expected_revision is null or p_expected_revision !~ '^(0|[1-9][0-9]*)$'
    or length(p_expected_revision)>19 then raise invalid_parameter_value; end if;
  begin expected:=p_expected_revision::bigint; exception when numeric_value_out_of_range then raise invalid_parameter_value; end;
  if not p_delete and (p_body is null or length(btrim(p_body,E' \t\n\r\f' || chr(11) || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))=0) then raise invalid_parameter_value; end if;
  select line_user_id into sender from public.articles where id=p_article_id;
  if sender is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(2,hashtext(sender));
  if not exists(select from private.app_users where user_id=private.memo_actor_id())
    or not exists(select from public.articles where id=p_article_id) then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(3,hashtext(p_article_id::text));
  select * into memo from private.article_memos where article_id=p_article_id for update;
  if coalesce(memo.revision,0)<>expected then
    return jsonb_build_object('status','conflict','body',memo.body,'revision',coalesce(memo.revision,0)::text);
  end if;
  if p_delete and memo.body is null then
    return jsonb_build_object('status','unchanged','body',null,'revision',coalesce(memo.revision,0)::text);
  end if;
  insert into private.article_memos(article_id,user_id,body,revision)
    values (p_article_id,private.memo_actor_id(),case when p_delete then null else p_body end,expected+1)
    on conflict(article_id) do update set body=excluded.body,revision=excluded.revision,updated_at=clock_timestamp()
    returning * into memo;
  return jsonb_build_object('status','ok','body',memo.body,'revision',memo.revision::text);
end $$;
alter function private.write_my_article_memo owner to atoyomin_memo_writer;
revoke all on function private.write_my_article_memo from public,anon,authenticated,service_role;

create function private.save_my_article_memo(p_article_id uuid,p_expected_revision text,p_body text) returns jsonb
language sql security definer set search_path='' return private.write_my_article_memo(p_article_id,p_expected_revision,p_body,false);
create function private.delete_my_article_memo(p_article_id uuid,p_expected_revision text) returns jsonb
language sql security definer set search_path='' return private.write_my_article_memo(p_article_id,p_expected_revision,null,true);

alter function private.get_my_article_memo owner to atoyomin_memo_writer;
alter function private.save_my_article_memo owner to atoyomin_memo_writer;
alter function private.delete_my_article_memo owner to atoyomin_memo_writer;
revoke all on function private.get_my_article_memo,private.save_my_article_memo,private.delete_my_article_memo from public,anon,authenticated,service_role;
grant execute on function private.get_my_article_memo,private.save_my_article_memo,private.delete_my_article_memo to authenticated;
create function public.get_my_article_memo(p_article_id uuid) returns jsonb language sql security invoker set search_path='' return private.get_my_article_memo(p_article_id);
create function public.save_my_article_memo(p_article_id uuid,p_expected_revision text,p_body text) returns jsonb language sql security invoker set search_path='' return private.save_my_article_memo(p_article_id,p_expected_revision,p_body);
create function public.delete_my_article_memo(p_article_id uuid,p_expected_revision text) returns jsonb language sql security invoker set search_path='' return private.delete_my_article_memo(p_article_id,p_expected_revision);
revoke all on function public.get_my_article_memo,public.save_my_article_memo,public.delete_my_article_memo from public,anon,authenticated,service_role;
grant execute on function public.get_my_article_memo,public.save_my_article_memo,public.delete_my_article_memo to authenticated;
revoke create on schema private from atoyomin_memo_writer;
