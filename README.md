# Dokitami ClearExit

Mini Employee Offboarding Tracker built for the Dokitami Full Stack Developer assessment.

**Every clearance signed. Every access closed. Every final pay guarded.**

ClearExit is more than a tracker. It flags exit risk before access leaks, records who signed each clearance and when, guards final pay, and gives HR a visible Clearance Help widget.

## Run it

```bash
npm install
npm run dev
```

Open the local URL Vite prints. The app works immediately in the demo workspace with no account and no backend setup. Clearly labelled demo records load on first visit so the full workflow is visible; clear local data to start fresh.

Production build:

```bash
npm test
npm run build
npm run preview
```

## Required assessment features

- Add employee: name, department, exit type, last working day
- Clearance checklist: Handover, Manager, IT, Admin, Finance, HR, each Done or Pending
- Automatic status: Not Started, In Progress, Ready for Final Pay, Closed
- Final pay in NGN with pay date and the required note: "Final pay will be paid when salaries are paid, except where stated otherwise by Management."
- Dashboard: total exits, fully cleared count, total final pay
- Filter by status and department
- Data persists after refresh through localStorage, and syncs to Supabase when signed in
- Bonus: search, edit employee, overdue flag

## Signature features

- **Command centre:** prioritised next-action queue for HR, IT, Admin and Finance, final pay run by pay date with blocked money flagged, and department risk
- **CSV employee import:** template download, header aliases, validation, skipped-row reporting and audit entries
- **Exit Risk Radar:** overdue exits, pending IT access near last day, incomplete pay after full clearance, and pay amount at risk
- **Signed clearance audit trail:** who signed, role owner, time, activity history, closed record lock, reopen with reason
- **Final Pay Guard:** gross pay, deductions, calculated net final pay, close blocked until clearance and pay details are complete
- **Bottleneck dashboard:** which clearance blocks the most open exits
- **Role queues:** HR, Manager, IT, Admin and Finance views
- **Exports:** CSV for HR and Finance, printable clearance certificate per employee, copy-ready reminder text
- **Visible Clearance Help widget:** Widgetflow, lead capture widgets for websites, launcher is always visible and opens on click, with a native help panel fallback

## Speed

- React, Vite and TypeScript with custom CSS, no heavy UI library and no stock images
- System fonts, text wordmark, local-first rendering
- Supabase and widget code load lazily after first paint
- Optimistic clearance toggles and memoised search and filters

## Security

- Supabase Auth with Row Level Security: each workspace can only read and write its own rows
- Audit events are append-only for app users through RLS policies
- Closed records are locked in the UI and by a database trigger; reopening requires a reason
- Client and database validation for required fields, exit types, dates and pay amounts
- React text escaping and CSV formula-injection sanitisation
- No service role key in the frontend; only the publishable anon key, protected by RLS
- The help widget receives no employee, pay, clearance or audit data
- Deployment headers include CSP, nosniff, referrer policy and permissions policy

## Supabase setup

1. Create or choose a Supabase project.
2. Run `supabase/migrations/202612150001_clearexit.sql` in the SQL editor.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Restart the dev server and create an HR account in the app.

Without those variables, ClearExit runs fully in the demo workspace with localStorage persistence.

## Widget setup

Set `VITE_WIDGETFLOW_WIDGET_ID` to a public Widgetflow embed ID. The launcher stays visible even if the embed is slow, and clicking it opens the widget or the native Clearance Help fallback.

## Project structure

```text
src/
  domain.ts                 status, risk, pay and formatting rules
  domain.test.ts            unit tests for core rules
  storage.ts                safe localStorage load and save
  cloud.ts                  Supabase row mapping and sync
  supabaseClient.ts         lazy Supabase client
  components/
    EmployeeForm.tsx
    EmployeeCard.tsx
    AuthPanel.tsx
    WidgetHelp.tsx
supabase/migrations/        tables, RLS policies, closed-record guard
```

## Candidate

Obadasa Kayode Benjamin  
Stack: React, Vite, TypeScript, Supabase, Widgetflow, lead capture widgets for websites
