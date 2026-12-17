-- 既存記事の保存時点の紐付けを推測せず、旧経路からの保存も未紐付けとして残す。
alter table public.articles
  add column link_id uuid,
  add constraint articles_line_link foreign key (link_id, line_user_id)
    references private.line_links (id, line_user_id);
create index articles_by_link on public.articles (link_id, created_at, id);

create role atoyomin_article_writer nologin noinherit;
grant atoyomin_article_writer to postgres;
grant usage, create on schema private to atoyomin_article_writer, atoyomin_account_reader;
grant usage on schema public to atoyomin_article_writer, atoyomin_account_reader;
grant select on private.line_links to atoyomin_article_writer;
grant insert (url,title,line_user_id,webhook_event_id,link_id) on public.articles to atoyomin_article_writer;
grant select (id,url,title,created_at,link_id) on public.articles to atoyomin_account_reader;

create policy "保存時に有効な紐付けだけを参照" on private.line_links
for select to atoyomin_article_writer using (unlinked_at is null);
create policy "受信処理から保存" on public.articles
for insert to atoyomin_article_writer with check (true);
create policy "現在の本人の紐付けに属する記事だけを参照" on public.articles
for select to atoyomin_account_reader using (
  link_id in (select id from private.line_links where user_id = auth.uid() and unlinked_at is null)
);

-- 署名検証した通知の発生時刻を渡す。時刻が不明ならNULLのまま比較し、紐付けない。
create function private.save_article(
  p_event_id text, p_sender text, p_url text, p_title text, p_event_at timestamptz
)
returns boolean language plpgsql security definer
set search_path = ''
as $$
declare
  active_id uuid;
begin
  if nullif(p_event_id,'') is null or nullif(p_sender,'') is null then
    raise invalid_parameter_value;
  end if;
  perform pg_advisory_xact_lock(2, hashtext(p_sender));
  select id into active_id from private.line_links
  where line_user_id = p_sender and unlinked_at is null and linked_at < p_event_at;

  insert into public.articles (webhook_event_id,line_user_id,url,title,link_id)
  values (p_event_id,p_sender,p_url,p_title,active_id)
  on conflict do nothing;
  return found;
end;
$$;

-- 解除後と未紐付けでは件数も返さない。安定関数内で同じスナップショットを使う。
create function private.list_my_articles(p_page integer, p_ascending boolean)
returns jsonb language plpgsql stable security definer
set search_path = ''
as $$
declare
  active_id uuid;
  result jsonb;
begin
  if p_page is null or p_page < 1 or p_ascending is null then raise invalid_parameter_value; end if;
  select link_id into active_id from private.get_my_account();
  if active_id is null then raise insufficient_privilege; end if;

  with page as (
    select id, title, created_at, url from public.articles where link_id = active_id
    order by case when p_ascending then created_at end,
      case when not p_ascending then created_at end desc, id
    limit 20 offset (p_page - 1)::bigint * 20
  )
  select jsonb_build_object(
    'total', (select count(*) from public.articles where link_id = active_id),
    'items', coalesce(jsonb_agg(page order by case when p_ascending then created_at end,
      case when not p_ascending then created_at end desc, id), '[]'::jsonb)
  ) into result from page;
  return result;
end;
$$;

alter function private.save_article owner to atoyomin_article_writer;
revoke all on function private.save_article from public, anon, authenticated, service_role;
grant execute on function private.save_article to service_role;

create function public.save_article(p_event_id text, p_sender text, p_url text, p_title text, p_event_at timestamptz)
returns boolean
language sql security invoker
set search_path = ''
return private.save_article(p_event_id, p_sender, p_url, p_title, p_event_at);
revoke all on function public.save_article from public, anon, authenticated, service_role;
grant execute on function public.save_article to service_role;

alter function private.list_my_articles owner to atoyomin_account_reader;
revoke all on function private.list_my_articles from public, anon, authenticated, service_role;
grant execute on function private.list_my_articles to authenticated;

create function public.list_my_articles(p_page integer, p_ascending boolean)
returns jsonb
language sql stable security invoker
set search_path = ''
return private.list_my_articles(p_page, p_ascending);
revoke all on function public.list_my_articles from public, anon, authenticated, service_role;
grant execute on function public.list_my_articles to authenticated;

revoke create on schema private from atoyomin_article_writer, atoyomin_account_reader;
