-- Spendwise schema (single-user, no sign-in). Run once in the Supabase SQL editor.
-- Safe to re-run: everything is "if not exists" / "drop policy if exists".
--
-- Tables are prefixed "spendwise_" so they can't clash with other tables in your Supabase project.

create table if not exists public.spendwise_settings (
  id              int primary key default 1 check (id = 1),      -- exactly one row
  monthly_budget  numeric(14,2) not null default 0 check (monthly_budget >= 0),
  cycle_start_day int not null default 25 check (cycle_start_day between 1 and 31),
  updated_at      timestamptz not null default now()
);

create table if not exists public.spendwise_expenses (
  id         text primary key,
  date       date not null,
  amount     numeric(14,2) not null,
  category   text not null default 'other',
  note       text not null default '',
  created_at bigint not null                    -- client timestamp (ms), keeps same-day ordering
);
create index if not exists spendwise_expenses_date_idx on public.spendwise_expenses (date);

-- One row per month plan; the line items (income / fixed / invest) live in a jsonb array.
create table if not exists public.spendwise_plan_months (
  month      text primary key check (month ~ '^\d{4}-\d{2}$'),   -- e.g. 2026-10
  items      jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- There is no sign-in, so the public anon key (which ships in the web app) is what grants access.
-- Anyone who has the app's URL can therefore read and change this data. Keep the URL private,
-- or put the deployment behind Vercel's password / deployment protection.
alter table public.spendwise_settings    enable row level security;
alter table public.spendwise_expenses    enable row level security;
alter table public.spendwise_plan_months enable row level security;

drop policy if exists "open access" on public.spendwise_settings;
drop policy if exists "open access" on public.spendwise_expenses;
drop policy if exists "open access" on public.spendwise_plan_months;

create policy "open access" on public.spendwise_settings    for all to anon, authenticated using (true) with check (true);
create policy "open access" on public.spendwise_expenses    for all to anon, authenticated using (true) with check (true);
create policy "open access" on public.spendwise_plan_months for all to anon, authenticated using (true) with check (true);
