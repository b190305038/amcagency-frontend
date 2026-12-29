# A.M.C. Agency — Sales Monitoring System

A complete sales-monitoring dashboard (sales & invoicing, shops/dealers, products & stock,
offers & cashback, targets, visits, attendance, accounting, reports, users) with role-based
access and a fully responsive, mobile-app-style layout.

This is a clean **Vite + React + React Router** rewrite of the original TanStack Start app —
same features, same UI, leaner stack.

## Stack

- **Vite** + **React 19** + **TypeScript**
- **React Router v7** (client-side routing — replaces TanStack Start/Router)
- **Tailwind CSS v4** (via `@tailwindcss/vite`) + `tw-animate-css`
- **Recharts** (charts), **lucide-react** (icons), **sonner** (toasts)
- Data is served by the **Django REST backend** (`../sales-monitoring-backend`) over
  JWT-authenticated REST endpoints. The client layer lives in `src/lib/api.ts` (auth + fetch)
  and `src/lib/store.ts` (an API-backed cache that keeps the original `useCollection` hook API).

## Getting started

> If a `node_modules` folder already exists in this project, delete it first (it was used only
> for verification and contains platform-specific binaries).

**1. Start the backend** (see `../sales-monitoring-backend/README.md`):

```bash
cd ../sales-monitoring-backend
python -m venv venv && venv\Scripts\activate   # Windows
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_data
python manage.py runserver                     # http://127.0.0.1:8000
```

**2. Start the frontend:**

```bash
npm install
npm run dev      # start the dev server (http://localhost:5173)
npm run build    # type-check + production build
npm run preview  # preview the production build
```

The API base URL is read from `VITE_API_URL` in `.env` (defaults to `http://127.0.0.1:8000/api`).
Open the printed local URL (default http://localhost:5173).

## Demo logins

Any of these accounts (password: `demo123`):

| Email | Role |
| --- | --- |
| admin@amc.com | Super Admin |
| manager@amc.com | Sales Manager |
| area@amc.com | Area Manager |
| sr@amc.com | Sales Officer |
| warehouse@amc.com | Warehouse Manager |
| accounts@amc.com | Accountant |

## Highlights

- **Role-based access** everywhere: the sidebar/bottom-nav, and every create/edit/delete action,
  are gated by the signed-in user's role (`src/lib/auth.tsx`). Sales Officers only see their own
  sales/shops. Writes are also enforced server-side by the backend's role matrix.
- **Attendance**: dedicated **Check In** / **Check Out** buttons, automatic time capture, automatic
  GPS location when the device allows it. Staff see only their own attendance; admins
  (Super Admin / Sales Manager) see the full roster and can edit it.
- **Mobile-first**: a fixed app-style **bottom navigation bar** on phones, a slide-out drawer for the
  full menu, and responsive grids/tables throughout.

## Project structure

```
src/
  main.tsx              app entry (Router + Auth + Toaster)
  App.tsx               route table
  styles.css            Tailwind v4 + design tokens
  lib/
    api.ts              REST client: base URL, JWT storage/refresh, collection registry
    store.ts            API-backed cache (useCollection/readCollection/append/mutate)
    auth.tsx            JWT auth context, roles & permissions
    types.ts mock.ts finance.ts payments.ts ...
  hooks/                use-mobile
  components/           app-shell (nav), crud-table, modals, invoice/shop views, ui/sonner
  pages/                one component per route (dashboard, sales, shops, …)
```
