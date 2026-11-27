-- Spendwise schema. Run once in the Supabase SQL editor (Dashboard -> SQL Editor -> New query).
-- Safe to re-run: everything is "if not exists" / "drop policy if exists".

create table if not exists public.settings (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  monthly_budget  numeric(14,2) not null default 0 check (monthly_budget >= 0),
  cycle_start_day int not null default 25 check (cycle_start_day between 1 and 31),
  updated_at      timestamptz not null default now()
);

create table if not exists public.expenses (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null,
  date       date not null,
  amount     numeric(14,2) not null,
  category   text not null default 'other',
  note       text not null default '',
  created_at bigint not null,                 -- client timestamp (ms), keeps same-day ordering
  primary key (user_id, id)
);
create index if not exists expenses_user_date_idx on public.expenses (user_id, date);

-- One row per month plan; the line items (income / fixed / invest) live in a jsonb array.
create table if not exists public.plan_months (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),   -- e.g. 2026-10
  items      jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

-- Row level security: each signed-in user can only see and change their own rows.
alter table public.settings    enable row level security;
alter table public.expenses    enable row level security;
alter table public.plan_months enable row level security;

drop policy if exists "own rows" on public.settings;
drop policy if exists "own rows" on public.expenses;
drop policy if exists "own rows" on public.plan_months;

create policy "own rows" on public.settings    for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.expenses    for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.plan_months for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
