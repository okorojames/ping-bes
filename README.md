# ping-bes

**Ping your backends to keep them alive** — a lightweight URL keep-alive and uptime monitoring dashboard built with **Next.js 16, TypeScript, Prisma 7, and Supabase PostgreSQL**. It periodically pings your applications so free-tier hosts (such as Render web services) don't spin down from inactivity, and gives you a simple dashboard to see whether they're up.

## Features

- **Scheduled keep-alive pings** — each registered URL is checked every **6 minutes**, safely inside Render's idle spin-down window.
- **Automatic retries** — a failed check retries twice at ~50-second intervals before returning to the normal 6-minute schedule.
- **Per-URL scheduling** — each URL has its own timer; adding or removing one never resets the others.
- **Dashboard** — view operational/down status, last HTTP code, response time, and recent ping history (last 20 checks per URL).
- **Manual controls** — ping a URL on demand, pause/resume it, or delete it with its history.
- **Admin login** — password-protected dashboard using a signed, `httpOnly` JWT session cookie.
- **SSRF protection** — URL validation allows only public `http://`/`https://` URLs on standard ports and rejects private/internal hosts and non-public IPs.
- **Serverless-friendly** — uses Supabase's transaction pooler with a small per-instance connection pool.
- **Low resource usage** — queries select only required columns, writes avoid returning full rows, the dashboard skips polling when the tab is hidden, and ping history is pruned after 30 days.

## How It Works

```text
cron-job.org (every minute)
        │  Authorization: Bearer CRON_SECRET
        ▼
GET /api/cron/ping (Vercel Function)
        │
        ├─ Query Supabase for URLs that are due
        ├─ Claim each URL with a short processing lease
        ├─ HTTP GET each due URL (8s timeout, redirects disabled)
        └─ Save latest status + append a PingLog row
```

The external scheduler calls `/api/cron/ping` every minute, but **URLs are only pinged when due**. Vercel's Hobby plan only supports daily cron jobs, so an external scheduler like [cron-job.org](https://cron-job.org/) is used for minute-level triggering.

### Scheduling Rules

1. A newly added URL becomes eligible on the next cron execution.
2. After a successful check, its next check is scheduled **6 minutes** after the attempt.
3. After a failed check, a retry is scheduled **50 seconds** later (picked up on the next minute's cron run).
4. Up to **2 retries** are attempted per failed cycle (3 total attempts).
5. After a failure cycle ends, the URL returns to its normal 6-minute schedule.
6. Manual pings are logged as `MANUAL` history entries without changing the schedule.

## Tech Stack

- [Next.js 16](https://nextjs.org/) (App Router, Route Handlers)
- [React 19](https://react.dev/) + [Tailwind CSS 4](https://tailwindcss.com/)
- [Prisma 7](https://www.prisma.io/) with `@prisma/adapter-pg` (`pg` driver)
- [Supabase PostgreSQL](https://supabase.com/) (transaction pooler at runtime)
- [jose](https://github.com/panva/jose) for JWT session tokens
- [ipaddr.js](https://github.com/whitequark/ipaddr.js) for URL/IP validation

## Getting Started

### Prerequisites

- Node.js 20.9+ and npm
- A PostgreSQL database (e.g. a Supabase project)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in the values:

```env
# Runtime connection — Supabase transaction pooler (port 6543)
DATABASE_URL="postgresql://USER:PASSWORD@aws-REGION.pooler.supabase.com:6543/postgres?pgbouncer=true"

# Prisma CLI connection — Supabase session pooler (port 5432)
DIRECT_URL="postgresql://USER:PASSWORD@aws-REGION.pooler.supabase.com:5432/postgres"

# Dashboard login password
ADMIN_PASSWORD="a-strong-password"

# JWT signing secret — at least 32 characters
AUTH_SECRET="generate-with-openssl-rand-base64-32"

# Shared secret for the cron endpoint — at least 32 characters
CRON_SECRET="generate-with-openssl-rand-base64-32"
```

Generate secrets with:

```bash
openssl rand -base64 32
```

> Never commit `.env` or real credentials. Use a dedicated database role if possible.

### 3. Set up the database

Generate the Prisma client and apply migrations:

```bash
npm run db:generate
npm run db:deploy
```

For local schema changes during development:

```bash
npm run db:migrate
```

### 4. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and log in with `ADMIN_PASSWORD`.

To test the cron endpoint locally:

```bash
curl -H "Authorization: Bearer YOUR_CRON_SECRET" http://localhost:3000/api/cron/ping
```

## Available Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Generate the Prisma client and build for production |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run db:generate` | Generate the Prisma client |
| `npm run db:migrate` | Create/apply a development migration |
| `npm run db:deploy` | Apply existing migrations to the database |
| `npm run db:studio` | Open Prisma Studio |

## API Endpoints

All dashboard endpoints require the `keepalive_session` auth cookie.

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/auth/login` | Log in with `{ "password": "..." }` |
| `POST` | `/api/auth/logout` | Clear the session cookie |
| `GET` | `/api/urls` | List monitored URLs (up to 20) |
| `POST` | `/api/urls` | Add a URL: `{ "url": "...", "name": "..." }` |
| `PATCH` | `/api/urls/:id` | Pause/resume: `{ "isActive": true \| false }` |
| `DELETE` | `/api/urls/:id` | Delete a URL and its ping history |
| `POST` | `/api/urls/:id/ping` | Manually ping a URL now |
| `GET` | `/api/urls/:id/history` | Get the last 20 ping history entries |
| `GET` | `/api/cron/ping` | Run scheduled checks (requires `Authorization: Bearer CRON_SECRET`) |

## Deployment

### Vercel

1. Push the repository to GitHub and import it in Vercel (Next.js preset).
2. Add the environment variables from `.env.example` in **Project Settings → Environment Variables** (Production). `.env` is not deployed automatically.
3. Deploy. The build command runs `prisma generate && next build`.
4. Ensure the production deployment is publicly reachable (do not enable Deployment Protection for the cron route).
5. If you use a new database, apply migrations once against it:

   ```bash
   npx prisma migrate deploy
   ```

   Do not run `migrate dev` in production.

6. For lower latency, set the Vercel function region close to your Supabase region (e.g. Frankfurt for `eu-central-1`).

### Supabase

- Use the **transaction pooler** URL (port `6543`) for `DATABASE_URL` in the Vercel runtime.
- Use the **session pooler** URL (port `5432`) for `DIRECT_URL` (Prisma CLI/migrations).
- The cron endpoint runs a real database query every minute, which also keeps a free Supabase project active.

### External Cron

Configure a job at [cron-job.org](https://cron-job.org/) (or any scheduler that supports per-minute runs):

| Setting | Value |
|---|---|
| URL | `https://YOUR-APP.vercel.app/api/cron/ping` |
| Method | `GET` |
| Schedule | Every 1 minute |
| Header | `Authorization: Bearer YOUR_CRON_SECRET` |

Vercel Hobby cron jobs run only once per day, so they cannot drive a 6-minute keep-alive schedule on their own.

## Project Structure

```text
prisma/
  schema.prisma              # MonitoredUrl + PingLog models
  migrations/                # SQL migrations
prisma.config.ts             # Prisma CLI config (uses DIRECT_URL)
src/
  app/
    page.tsx                 # Protected dashboard entry
    login/                   # Login page
    api/
      auth/login|logout/     # Session endpoints
      urls/                  # List/add URLs, pause/resume/delete
      urls/[id]/ping/        # Manual ping
      urls/[id]/history/     # Recent ping history
      cron/ping/             # Scheduled monitoring endpoint
  components/
    dashboard.tsx            # Monitor dashboard UI
    login-form.tsx           # Login form
  lib/
    prisma.ts                # Prisma client with pg adapter
    auth.ts                  # JWT session + cron auth helpers
    ping.ts                  # HTTP keep-alive ping utility
    url-validation.ts        # SSRF-safe URL validation
```

## Data Model

- **MonitoredUrl** — URL, optional name, active flag, latest check result, and scheduling state (`nextPingAt`, `nextScheduledPingAt`, `retryCount`, `processingUntil`).
- **PingLog** — one row per scheduled or manual attempt (`source`, `attemptNumber`, `success`, HTTP status, response time, error message). Rows older than 30 days are pruned automatically by the cron endpoint.

## Security Notes

- Dashboard routes require a valid session cookie; the cron route requires the bearer `CRON_SECRET`.
- Password and secret comparisons use timing-safe checks.
- URL validation blocks localhost, private hostnames, private/reserved IP ranges, and non-standard ports to reduce SSRF risk.
- Keep `ADMIN_PASSWORD`, `AUTH_SECRET`, `CRON_SECRET`, and database credentials secret. Rotate them immediately if they are ever exposed.
