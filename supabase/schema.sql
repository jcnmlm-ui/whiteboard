-- 隨手板 資料庫結構
-- 所有物件都用 sh_ 前綴，放進已經有其他用途的 Supabase 專案也不會互相干擾。
-- 在 Supabase 後台 SQL Editor 貼上整份執行即可（可重複執行）。
-- 執行完後，再執行 allow_me.sql，把你的 Email 加入白名單。

-- ① 白名單：只有這裡列出的 Email 才能讀寫隨手板的資料。
--    啟用 RLS 但不給任何 policy = 前端完全碰不到這張表，只有後台能改。
create table if not exists public.sh_allowed (
  email text primary key
);
alter table public.sh_allowed enable row level security;

create or replace function public.sh_ok()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.sh_allowed
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.sh_ok() from public;
grant execute on function public.sh_ok() to authenticated;

-- ② 項目（便條 note ／ 群組 group）
create table if not exists public.sh_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind        text not null default 'note' check (kind in ('note','group')),
  text        text not null default '',
  x           double precision not null default 0,   -- 屬於群組的便條：相對群組左上角
  y           double precision not null default 0,
  w           double precision not null default 200,
  h           double precision,                       -- 只有群組有高度
  color       smallint not null default 0,
  z           integer not null default 0,
  parent_id   uuid references public.sh_items(id) on delete set null,
  collapsed   boolean not null default false,
  due         date,
  due_time    time,
  remind_min  integer not null default 0,             -- -1 = 不提醒
  done        boolean not null default false,
  urls        jsonb not null default '[]'::jsonb,     -- ["https://…", …]
  image_path  text,                                   -- Storage: sh-files/<user_id>/<檔名>
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists sh_items_user_idx   on public.sh_items (user_id);
create index if not exists sh_items_parent_idx on public.sh_items (parent_id);

-- ③ 關聯（兩個項目之間的連線，可加標籤與箭頭）
create table if not exists public.sh_relations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  a           uuid not null references public.sh_items(id) on delete cascade,
  b           uuid not null references public.sh_items(id) on delete cascade,
  label       text not null default '',
  directed    boolean not null default false,         -- true = 箭頭由 a 指向 b
  created_at  timestamptz not null default now(),
  check (a <> b)
);
create index if not exists sh_rel_user_idx on public.sh_relations (user_id);
create index if not exists sh_rel_a_idx on public.sh_relations (a);
create index if not exists sh_rel_b_idx on public.sh_relations (b);

-- ④ updated_at 自動更新
create or replace function public.sh_touch()
returns trigger language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists sh_items_touch on public.sh_items;
create trigger sh_items_touch before update on public.sh_items
  for each row execute function public.sh_touch();

-- ⑤ RLS：只能讀寫自己的資料，而且 Email 要在白名單內
alter table public.sh_items     enable row level security;
alter table public.sh_relations enable row level security;

drop policy if exists sh_items_own on public.sh_items;
create policy sh_items_own on public.sh_items
  for all to authenticated
  using      (user_id = (select auth.uid()) and public.sh_ok())
  with check (user_id = (select auth.uid()) and public.sh_ok());

drop policy if exists sh_relations_own on public.sh_relations;
create policy sh_relations_own on public.sh_relations
  for all to authenticated
  using      (user_id = (select auth.uid()) and public.sh_ok())
  with check (user_id = (select auth.uid()) and public.sh_ok());

-- ⑥ 即時同步（電腦改了，手機立刻更新）
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sh_items') then
    alter publication supabase_realtime add table public.sh_items;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sh_relations') then
    alter publication supabase_realtime add table public.sh_relations;
  end if;
end $$;

-- ⑦ 圖片儲存（私人 bucket，檔案放在 <user_id>/ 資料夾下）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sh-files', 'sh-files', false, 10485760, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists sh_files_own on storage.objects;
create policy sh_files_own on storage.objects
  for all to authenticated
  using (
    bucket_id = 'sh-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.sh_ok()
  )
  with check (
    bucket_id = 'sh-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.sh_ok()
  );
