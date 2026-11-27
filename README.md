# Spendwise

A modern, mobile-first personal expense tracker with a custom budget cycle — a rebuild of an AppSheet app,
installable as a PWA. Amounts are shown in BDT (৳).

## Features

- **Quick add** — log an expense as it happens: amount, category, optional note, and date (defaults to today).
- **Daily history** — expenses grouped by day with a total for each day, browsable cycle by cycle. Tap any entry
  to edit or delete it (with undo).
- **Custom budget cycle** — instead of a fixed calendar month, set the day of the month your cycle restarts
  (e.g. 25th, to match a salary date). A cycle runs from that day up to (not including) its next occurrence;
  set it to 1 for a plain calendar month. Budget math and the History tab both follow this cycle.
- **Budgets** — set a budget per cycle and see:
  - **Daily budget**: cycle budget ÷ days in the cycle
  - **Left today**: what you can still spend today
  - **Adjusted daily**: what's left for the cycle (as of the start of today) ÷ days remaining, so overspending
    earlier in the cycle lowers your allowance, and underspending raises it
  - **Remaining for the cycle** with a progress bar
- **Monthly plan** — a Plan tab replacing the spreadsheet: enter income, fixed expenses and investments/savings
  for each cycle and see the **investable amount** (income − fixed), **remaining** (after investments) and the
  resulting **daily budget**. Every month is kept, so you can browse past plans; a new month can be copied from the
  previous one. Line items are editable, and one tap sets the remaining amount as your cycle budget.
- **Light & dark mode**, installable to your home screen (PWA manifest + offline-capable service worker).
- **Backup** — export/import all data as JSON from the Budget tab (import replaces what's in your account).

Data lives in a [Supabase](https://supabase.com) Postgres database behind email/password sign-in, so it is the same on
every device. Row level security means each account can only read and write its own rows.

## Supabase setup

1. Create a project at supabase.com.
2. In **SQL Editor**, run `supabase/schema.sql` (tables + row level security policies).
3. In **Project Settings → API**, copy the project URL and the `anon` key into `.env.local` (see `.env.example`):
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. On Vercel, add the same two variables under
   Project Settings → Environment Variables and redeploy.
4. Open the app and create your account. Then, since this is a personal app, turn off
   **Authentication → Sign In / Providers → Allow new users to sign up** so nobody else can register.
   (Email confirmation is on by default; you can turn it off in the same place if you don't want the email step.)
5. If this browser still has data from the old local-only version, the Budget tab shows an
   **Upload to my account** button.

## Development

```bash
npm install
npm run dev       # start dev server
npm test          # run unit tests
npm run build     # typecheck + production build into dist/
```

Deployment is configured for Vercel (`vercel.json`); the build output (`dist/`) can also be hosted on any other
static host.
