create table public.articles (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  title text,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  line_user_id text not null,
  webhook_event_id text not null unique
);

alter table public.articles enable row level security;

revoke all on table public.articles from public, anon, authenticated;
grant select, insert on table public.articles to service_role;
