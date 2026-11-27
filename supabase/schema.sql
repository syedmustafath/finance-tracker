-- Spendwise schema (single-user, no sign-in). Run once in the Supabase SQL editor.
-- Safe to re-run: everything is "if not exists" / "drop policy if exists".
--
-- If you already ran the earlier sign-in version of this file, drop its tables first:
--   drop table if exists public.expenses, public.plan_months, public.settings;

create table if not exists public.settings (
  id              int primary key default 1 check (id = 1),      -- exactly one row
  monthly_budget  numeric(14,2) not null default 0 check (monthly_budget >= 0),
  cycle_start_day int not null default 25 check (cycle_start_day between 1 and 31),
  updated_at      timestamptz not null default now()
);

create table if not exists public.expenses (
  id         text primary key,
  date       date not null,
  amount     numeric(14,2) not null,
  category   text not null default 'other',
  note       text not null default '',
  created_at bigint not null                    -- client timestamp (ms), keeps same-day ordering
);
create index if not exists expenses_date_idx on public.expenses (date);

-- One row per month plan; the line items (income / fixed / invest) live in a jsonb array.
create table if not exists public.plan_months (
  month      text primary key check (month ~ '^\d{4}-\d{2}$'),   -- e.g. 2026-10
  items      jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- There is no sign-in, so the public anon key (which ships in the web app) is what grants access.
-- Anyone who has the app's URL can therefore read and change this data. Keep the URL private,
-- or put the deployment behind Vercel's password / deployment protection.
alter table public.settings    enable row level security;
alter table public.expenses    enable row level security;
alter table public.plan_months enable row level security;

drop policy if exists "open access" on public.settings;
drop policy if exists "open access" on public.expenses;
drop policy if exists "open access" on public.plan_months;

create policy "open access" on public.settings    for all to anon, authenticated using (true) with check (true);
create policy "open access" on public.expenses    for all to anon, authenticated using (true) with check (true);
create policy "open access" on public.plan_months for all to anon, authenticated using (true) with check (true);
