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

-- ── 保活心跳表（2026-12 新增；老项目只需执行本段，整段可重复执行）──
-- GitHub Actions 的 Keep-alive 每 6 小时用 anon key 往这张表 upsert 一行，
-- 给 Supabase 免费版项目制造真实的数据库写入活动（口径说明见 .github/workflows/keepalive.yml）。
-- 单行表、不含任何用户数据：anon 可读可写这一行，其余角色无权限。
create table if not exists public.keepalive_ping (
  id smallint primary key check (id = 1),
  run_id text not null,
  pinged_at timestamptz not null default now()
);

alter table public.keepalive_ping enable row level security;

-- upsert = insert … on conflict do update：insert、update 各需一条策略；
-- Prefer: return=representation 的读回校验还需要 select 策略。
drop policy if exists "anon read heartbeat" on public.keepalive_ping;
create policy "anon read heartbeat" on public.keepalive_ping
  for select to anon using (true);

drop policy if exists "anon insert heartbeat" on public.keepalive_ping;
create policy "anon insert heartbeat" on public.keepalive_ping
  for insert to anon with check (true);

drop policy if exists "anon update heartbeat" on public.keepalive_ping;
create policy "anon update heartbeat" on public.keepalive_ping
  for update to anon using (true);
