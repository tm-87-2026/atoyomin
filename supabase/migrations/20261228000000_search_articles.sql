grant create on schema private to atoyomin_account_reader;

-- 端末で計算した保存日の境界を使い、件数とページを同じスナップショットで読む。
create function private.search_my_articles(
  p_page integer,
  p_ascending boolean,
  p_query text default null,
  p_from timestamptz default null,
  p_until timestamptz default null
)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  active_id uuid;
  result jsonb;
  -- ブラウザの String.trim() と同じ空白を除き、照合順序によらず英字の大文字を小文字にする。
  uppercase constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  lowercase constant text := 'abcdefghijklmnopqrstuvwxyz';
  query text := nullif(translate(
    btrim(p_query, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'),
    uppercase, lowercase
  ), '');
begin
  if p_page is null or p_page < 1 or p_ascending is null or p_from >= p_until then
    raise invalid_parameter_value;
  end if;
  select link_id into active_id from private.get_my_account();
  if active_id is null then raise insufficient_privilege; end if;

  with matching as (
    select id, title, created_at, url
    from public.articles
    where link_id = active_id
      and (p_from is null or created_at >= p_from)
      and (p_until is null or created_at < p_until)
      and (query is null
        or strpos(translate(title, uppercase, lowercase), query) > 0
        or strpos(translate(url, uppercase, lowercase), query) > 0)
  ), page as (
    select * from matching
    order by case when p_ascending then created_at end,
      case when not p_ascending then created_at end desc, id
    limit 20 offset (p_page - 1)::bigint * 20
  )
  select jsonb_build_object(
    'total', (select count(*) from matching),
    'items', coalesce(jsonb_agg(page order by case when p_ascending then created_at end,
      case when not p_ascending then created_at end desc, id), '[]'::jsonb)
  ) into result from page;
  return result;
end;
$$;

alter function private.search_my_articles owner to atoyomin_account_reader;
revoke all on function private.search_my_articles from public, anon, authenticated, service_role;
grant execute on function private.search_my_articles to authenticated;

create function public.search_my_articles(
  p_page integer,
  p_ascending boolean,
  p_query text default null,
  p_from timestamptz default null,
  p_until timestamptz default null
)
returns jsonb
language sql stable security invoker
set search_path = ''
return private.search_my_articles(p_page, p_ascending, p_query, p_from, p_until);

revoke all on function public.search_my_articles from public, anon, authenticated, service_role;
grant execute on function public.search_my_articles to authenticated;

create or replace function private.list_my_articles(p_page integer, p_ascending boolean)
returns jsonb
language sql stable security definer
set search_path = ''
return private.search_my_articles(p_page, p_ascending);

revoke create on schema private from atoyomin_account_reader;
