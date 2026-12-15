-- SRS — table snapshot + RLS (à coller dans Supabase SQL Editor)
-- Voir aussi docs/supabase-setup.md et le guide Project docs/guide-supabase-srs.md

create table if not exists public.app_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  snapshot jsonb not null,
  app_version text null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists trg_app_snapshots_updated_at on public.app_snapshots;
create trigger trg_app_snapshots_updated_at
before update on public.app_snapshots
for each row
execute function public.set_updated_at();

alter table public.app_snapshots enable row level security;

drop policy if exists "select own snapshot" on public.app_snapshots;
create policy "select own snapshot"
on public.app_snapshots
for select
using (auth.uid() = user_id);

drop policy if exists "insert own snapshot" on public.app_snapshots;
create policy "insert own snapshot"
on public.app_snapshots
for insert
with check (auth.uid() = user_id);

drop policy if exists "update own snapshot" on public.app_snapshots;
create policy "update own snapshot"
on public.app_snapshots
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "delete own snapshot" on public.app_snapshots;
create policy "delete own snapshot"
on public.app_snapshots
for delete
using (auth.uid() = user_id);

grant select, insert, update, delete on public.app_snapshots to anon, authenticated;
