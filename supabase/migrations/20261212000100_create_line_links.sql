create table private.line_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references private.app_users,
  line_user_id text not null check (line_user_id <> ''),
  linked_at timestamptz not null default clock_timestamp(),
  unlinked_at timestamptz,
  unique (id, line_user_id)
);

create unique index active_user_link on private.line_links (user_id) where unlinked_at is null;
create unique index active_line_link on private.line_links (line_user_id) where unlinked_at is null;

-- 利用者ごとに直近の試行だけを保持し、再開始で古いIDと照合情報をまとめて破棄する。
create table private.link_attempts (
  user_id uuid primary key references private.app_users,
  attempt_id uuid not null unique,
  code_hash bytea not null unique,
  line_user_id text,
  token_hash bytea unique,
  nonce_hash bytea unique,
  expires_at timestamptz not null,
  state text not null check (state in (
    'started', 'claimed', 'ready', 'pending', 'cancelled', 'failed', 'linked'
  ))
);

create index attempts_by_sender on private.link_attempts (line_user_id);
create table private.link_events (
  event_id text primary key check (event_id <> '')
);

alter table private.line_links enable row level security;
alter table private.link_attempts enable row level security;
alter table private.link_events enable row level security;
revoke all on private.line_links, private.link_attempts, private.link_events
  from public, anon, authenticated, service_role;

create role atoyomin_link_manager nologin noinherit;
grant atoyomin_link_manager to postgres;
grant usage, create on schema private to atoyomin_link_manager, atoyomin_account_reader;
grant usage on schema private to service_role;
grant usage on schema extensions to atoyomin_link_manager;
grant select on private.line_links to atoyomin_account_reader;
create policy "本人の有効な紐付けだけを参照"
on private.line_links for select to atoyomin_account_reader
using (user_id = auth.uid() and unlinked_at is null);

-- 紐付け操作では他の利用者との競合を調べる。管理者行は解除との順序を決めるためにロックする。
grant select on private.app_users, private.app_admins to atoyomin_link_manager;
grant update (user_id) on private.app_admins to atoyomin_link_manager;
grant select, insert, update on private.link_attempts to atoyomin_link_manager;
grant select, insert, update (unlinked_at) on private.line_links to atoyomin_link_manager;
grant insert on private.link_events to atoyomin_link_manager;

create policy "管理一覧用の台帳照会" on private.app_users
for select to atoyomin_link_manager using (true);
create policy "本人の管理権限の確認" on private.app_admins
for select to atoyomin_link_manager using (user_id = auth.uid());
create policy "管理者行のロックのみ" on private.app_admins
for update to atoyomin_link_manager using (user_id = auth.uid()) with check (false);
create policy "紐付け履歴の管理" on private.line_links
to atoyomin_link_manager using (true) with check (true);
create policy "試行の管理" on private.link_attempts
to atoyomin_link_manager using (true) with check (true);
create policy "イベントIDの登録" on private.link_events
for insert to atoyomin_link_manager with check (true);

drop function public.get_my_account();
drop function private.get_my_account();
create function private.get_my_account()
returns table (display_name text, is_admin boolean, link_id uuid)
language sql stable security definer
set search_path = ''
begin atomic
  select u.display_name, a.user_id is not null, l.id
  from private.app_users as u
  left join private.app_admins as a on a.user_id = u.user_id
  left join private.line_links as l on l.user_id = u.user_id and l.unlinked_at is null
  where u.user_id = auth.uid();
end;

-- 認証スキーマへの広い権限を持たせず、定義時に解決した本人IDだけを使う。
create function private.actor_id()
returns uuid language sql stable security invoker
set search_path = ''
return auth.uid();

revoke all on function private.actor_id() from public, anon, authenticated, service_role;
grant execute on function private.actor_id() to atoyomin_link_manager;

create function private.start_line_link()
returns table (attempt_id uuid, start_code text, expires_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := private.actor_id();
begin
  if not exists (select from private.app_users where user_id = actor) then return; end if;
  -- 成立と開始が同時でも、成立済みの状態で新しい試行を作らない。
  perform pg_advisory_xact_lock(1, hashtext(actor::text));
  if exists (select from private.line_links where user_id = actor and unlinked_at is null) then
    return;
  end if;
  attempt_id := gen_random_uuid();
  start_code := encode(extensions.gen_random_bytes(16), 'hex');
  expires_at := clock_timestamp() + interval '10 minutes';
  insert into private.link_attempts (user_id, attempt_id, code_hash, expires_at, state)
  values (actor, attempt_id, sha256(convert_to(start_code,'utf8')), expires_at, 'started')
  on conflict (user_id) do update set
    attempt_id = excluded.attempt_id, code_hash = excluded.code_hash,
    expires_at = excluded.expires_at, state = 'started',
    token_hash = null, nonce_hash = null, line_user_id = null;
  return next;
end;
$$;

-- 署名検証済みのトークに対してだけ呼ぶ。トークン取得より先に送信者を固定する。
create function private.claim_line_link(p_event_id text, p_sender text, p_code text)
returns uuid language plpgsql security definer
set search_path = ''
as $$
declare
  claimed uuid;
begin
  if nullif(p_sender, '') is null or nullif(p_event_id, '') is null then return null; end if;
  insert into private.link_events values (p_event_id) on conflict do nothing;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(2, hashtext(p_sender));
  if exists (select from private.line_links where line_user_id = p_sender and unlinked_at is null) then
    update private.link_attempts set state = 'failed'
    where code_hash = sha256(convert_to(p_code,'utf8')) and state = 'started';
    return null;
  end if;
  update private.link_attempts set state = 'claimed', line_user_id = p_sender
  where code_hash = sha256(convert_to(p_code,'utf8')) and state = 'started'
    and expires_at > clock_timestamp()
  returning attempt_id into claimed;
  return claimed;
end;
$$;

create function private.set_line_token(p_attempt_id uuid, p_sender text, p_token_hash text)
returns boolean language plpgsql security definer
set search_path = ''
as $$
begin
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then return false; end if;
  update private.link_attempts set state = 'ready', token_hash = decode(p_token_hash,'hex')
  where attempt_id = p_attempt_id and line_user_id = p_sender
    and state = 'claimed' and expires_at > clock_timestamp();
  return found;
end;
$$;

create function private.check_line_token(p_token_hash text)
returns uuid language sql stable security definer
set search_path = ''
begin atomic
  select attempt_id from private.link_attempts
  where user_id = auth.uid() and encode(token_hash,'hex') = p_token_hash
    and state = 'ready' and expires_at > statement_timestamp();
end;

create function private.confirm_line_link(p_attempt_id uuid, p_token_hash text)
returns text language plpgsql security definer
set search_path = ''
as $$
declare
  nonce text := encode(extensions.gen_random_bytes(32), 'base64');
begin
  update private.link_attempts
  set state = 'pending', nonce_hash = sha256(convert_to(nonce,'utf8'))
  where attempt_id = p_attempt_id and user_id = private.actor_id() and state = 'ready'
    and expires_at > clock_timestamp() and encode(token_hash,'hex') = p_token_hash;
  if found then return nonce; end if;
  return null;
end;
$$;

create function private.cancel_line_link(p_attempt_id uuid)
returns boolean language plpgsql security definer
set search_path = ''
as $$
begin
  update private.link_attempts set state = 'cancelled'
  where attempt_id = p_attempt_id and user_id = private.actor_id()
    and state in ('started', 'claimed', 'ready', 'pending');
  return found;
end;
$$;

create function private.line_link_status(p_attempt_id uuid)
returns text language sql stable security definer
set search_path = ''
begin atomic
  select case when state in ('started', 'claimed', 'ready', 'pending')
    and expires_at <= statement_timestamp() then 'expired' else state end
  from private.link_attempts where user_id = auth.uid() and attempt_id = p_attempt_id;
end;

-- 失敗通知はnonceで特定できれば消費する。成功にはさらに送信者の一致が必要。
create function private.finish_line_link(p_event_id text, p_sender text, p_nonce text, p_success boolean)
returns boolean language plpgsql security definer
set search_path = ''
as $$
declare
  attempt private.link_attempts%rowtype;
begin
  if nullif(p_event_id, '') is null or p_success is null then return false; end if;
  insert into private.link_events values (p_event_id) on conflict do nothing;
  if not found then return false; end if;
  select * into attempt from private.link_attempts
  where nonce_hash = sha256(convert_to(p_nonce,'utf8')) and state = 'pending';
  if not found then return false; end if;

  -- 全処理で送信者→利用者→試行行の順にロックを取得する。
  perform pg_advisory_xact_lock(2, hashtext(attempt.line_user_id));
  perform pg_advisory_xact_lock(1, hashtext(attempt.user_id::text));
  if p_success and p_sender is distinct from attempt.line_user_id then return false; end if;
  update private.link_attempts set state = 'failed'
  where attempt_id = attempt.attempt_id and state = 'pending' and expires_at > clock_timestamp();
  if not found or not p_success then return false; end if;

  insert into private.line_links (user_id, line_user_id)
  values (attempt.user_id, attempt.line_user_id) on conflict do nothing;
  if not found then return false; end if;
  update private.link_attempts set state = 'linked' where attempt_id = attempt.attempt_id;
  update private.link_attempts set state = 'failed'
  where line_user_id = attempt.line_user_id and state in ('claimed','ready','pending');
  return true;
end;
$$;

-- 内部共通処理を直接実行する権限はクライアントに与えない。
create function private.unlink_line(p_user_id uuid, p_link_id uuid)
returns boolean language plpgsql security invoker
set search_path = ''
as $$
declare
  sender text;
begin
  select line_user_id into sender from private.line_links
  where id = p_link_id and user_id = p_user_id and unlinked_at is null;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(2, hashtext(sender));
  update private.line_links set unlinked_at = clock_timestamp()
  where id = p_link_id and user_id = p_user_id and unlinked_at is null;
  if not found then return false; end if;
  update private.link_attempts set state = 'cancelled'
  where line_user_id = sender and state in ('claimed','ready','pending','linked');
  return true;
end;
$$;
revoke all on function private.unlink_line(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function private.unlink_line(uuid,uuid) to atoyomin_link_manager;

create function private.unlink_my_line(p_link_id uuid)
returns boolean language sql security definer
set search_path = ''
return private.unlink_line(auth.uid(), p_link_id);

create function private.require_admin()
returns void language plpgsql security invoker
set search_path = ''
as $$
begin
  perform 1 from private.app_admins where user_id = private.actor_id() for share;
  if not found then raise insufficient_privilege; end if;
end;
$$;
revoke all on function private.require_admin() from public, anon, authenticated, service_role;
grant execute on function private.require_admin() to atoyomin_link_manager;

create function private.admin_unlink_line(p_user_id uuid, p_link_id uuid)
returns boolean language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return private.unlink_line(p_user_id, p_link_id);
end;
$$;

create function private.list_line_accounts(p_page integer)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform private.require_admin();
  if p_page is null or p_page < 1 then raise invalid_parameter_value; end if;
  with accounts as (
    select u.user_id, u.display_name, l.id as link_id from private.app_users u
    left join private.line_links l on l.user_id = u.user_id and l.unlinked_at is null
  ), page as (
    select * from accounts order by display_name limit 20 offset (p_page - 1)::bigint * 20
  )
  select jsonb_build_object('total', (select count(*) from accounts),
    'items', coalesce(jsonb_agg(page order by display_name), '[]'::jsonb))
  into result from page;
  return result;
end;
$$;

-- 公開関数は呼出元の権限で、対応する非公開関数だけを実行する。

alter function private.get_my_account owner to atoyomin_account_reader;
revoke all on function private.get_my_account from public, anon, authenticated, service_role;
grant execute on function private.get_my_account to authenticated;

create function public.get_my_account()
returns table (display_name text, is_admin boolean, link_id uuid)
language sql stable security invoker
set search_path = ''
begin atomic
  select * from private.get_my_account();
end;
revoke all on function public.get_my_account from public, anon, authenticated, service_role;
grant execute on function public.get_my_account to authenticated;

alter function private.start_line_link owner to atoyomin_link_manager;
revoke all on function private.start_line_link from public, anon, authenticated, service_role;
grant execute on function private.start_line_link to authenticated;

create function public.start_line_link()
returns table (attempt_id uuid, start_code text, expires_at timestamptz)
language sql security invoker
set search_path = ''
begin atomic
  select * from private.start_line_link();
end;
revoke all on function public.start_line_link from public, anon, authenticated, service_role;
grant execute on function public.start_line_link to authenticated;

alter function private.claim_line_link owner to atoyomin_link_manager;
revoke all on function private.claim_line_link from public, anon, authenticated, service_role;
grant execute on function private.claim_line_link to service_role;

create function public.claim_line_link(p_event_id text, p_sender text, p_code text)
returns uuid
language sql security invoker
set search_path = ''
return private.claim_line_link(p_event_id, p_sender, p_code);
revoke all on function public.claim_line_link from public, anon, authenticated, service_role;
grant execute on function public.claim_line_link to service_role;

alter function private.set_line_token owner to atoyomin_link_manager;
revoke all on function private.set_line_token from public, anon, authenticated, service_role;
grant execute on function private.set_line_token to service_role;

create function public.set_line_token(p_attempt_id uuid, p_sender text, p_token_hash text)
returns boolean
language sql security invoker
set search_path = ''
return private.set_line_token(p_attempt_id, p_sender, p_token_hash);
revoke all on function public.set_line_token from public, anon, authenticated, service_role;
grant execute on function public.set_line_token to service_role;

alter function private.check_line_token owner to atoyomin_link_manager;
revoke all on function private.check_line_token from public, anon, authenticated, service_role;
grant execute on function private.check_line_token to authenticated;

create function public.check_line_token(p_token_hash text)
returns uuid
language sql stable security invoker
set search_path = ''
return private.check_line_token(p_token_hash);
revoke all on function public.check_line_token from public, anon, authenticated, service_role;
grant execute on function public.check_line_token to authenticated;

alter function private.confirm_line_link owner to atoyomin_link_manager;
revoke all on function private.confirm_line_link from public, anon, authenticated, service_role;
grant execute on function private.confirm_line_link to authenticated;

create function public.confirm_line_link(p_attempt_id uuid, p_token_hash text)
returns text
language sql security invoker
set search_path = ''
return private.confirm_line_link(p_attempt_id, p_token_hash);
revoke all on function public.confirm_line_link from public, anon, authenticated, service_role;
grant execute on function public.confirm_line_link to authenticated;

alter function private.cancel_line_link owner to atoyomin_link_manager;
revoke all on function private.cancel_line_link from public, anon, authenticated, service_role;
grant execute on function private.cancel_line_link to authenticated;

create function public.cancel_line_link(p_attempt_id uuid)
returns boolean
language sql security invoker
set search_path = ''
return private.cancel_line_link(p_attempt_id);
revoke all on function public.cancel_line_link from public, anon, authenticated, service_role;
grant execute on function public.cancel_line_link to authenticated;

alter function private.line_link_status owner to atoyomin_link_manager;
revoke all on function private.line_link_status from public, anon, authenticated, service_role;
grant execute on function private.line_link_status to authenticated;

create function public.line_link_status(p_attempt_id uuid)
returns text
language sql stable security invoker
set search_path = ''
return private.line_link_status(p_attempt_id);
revoke all on function public.line_link_status from public, anon, authenticated, service_role;
grant execute on function public.line_link_status to authenticated;

alter function private.finish_line_link owner to atoyomin_link_manager;
revoke all on function private.finish_line_link from public, anon, authenticated, service_role;
grant execute on function private.finish_line_link to service_role;

create function public.finish_line_link(p_event_id text, p_sender text, p_nonce text, p_success boolean)
returns boolean
language sql security invoker
set search_path = ''
return private.finish_line_link(p_event_id, p_sender, p_nonce, p_success);
revoke all on function public.finish_line_link from public, anon, authenticated, service_role;
grant execute on function public.finish_line_link to service_role;

alter function private.unlink_my_line owner to atoyomin_link_manager;
revoke all on function private.unlink_my_line from public, anon, authenticated, service_role;
grant execute on function private.unlink_my_line to authenticated;

create function public.unlink_my_line(p_link_id uuid)
returns boolean
language sql security invoker
set search_path = ''
return private.unlink_my_line(p_link_id);
revoke all on function public.unlink_my_line from public, anon, authenticated, service_role;
grant execute on function public.unlink_my_line to authenticated;

alter function private.admin_unlink_line owner to atoyomin_link_manager;
revoke all on function private.admin_unlink_line from public, anon, authenticated, service_role;
grant execute on function private.admin_unlink_line to authenticated;

create function public.admin_unlink_line(p_user_id uuid, p_link_id uuid)
returns boolean
language sql security invoker
set search_path = ''
return private.admin_unlink_line(p_user_id, p_link_id);
revoke all on function public.admin_unlink_line from public, anon, authenticated, service_role;
grant execute on function public.admin_unlink_line to authenticated;

alter function private.list_line_accounts owner to atoyomin_link_manager;
revoke all on function private.list_line_accounts from public, anon, authenticated, service_role;
grant execute on function private.list_line_accounts to authenticated;

create function public.list_line_accounts(p_page integer)
returns jsonb
language sql security invoker
set search_path = ''
return private.list_line_accounts(p_page);
revoke all on function public.list_line_accounts from public, anon, authenticated, service_role;
grant execute on function public.list_line_accounts to authenticated;

revoke create on schema private from atoyomin_link_manager, atoyomin_account_reader;
