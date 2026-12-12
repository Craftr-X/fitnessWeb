-- FitUp 用户数据表：一个用户一行，整文档（jsonb）存储。
-- 在 Supabase 控制台 SQL Editor 执行可幂等重复应用。

create table if not exists public.user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_data_is_object check (jsonb_typeof(data) = 'object'),
  constraint user_data_size_limit check (pg_column_size(data) <= 524288)
);

-- 服务端自动刷新 updated_at，防止客户端伪造或遗漏时间戳
create or replace function public.set_user_data_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_data_updated_at on public.user_data;
create trigger trg_user_data_updated_at
  before update on public.user_data
  for each row
  execute function public.set_user_data_updated_at();

-- 行级安全：每个登录用户只能读写自己的那一行，这是数据隔离的根本保证
alter table public.user_data enable row level security;

drop policy if exists "users manage own row" on public.user_data;
create policy "users manage own row" on public.user_data
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
