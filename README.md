# Campus SkillSwap

Campus SkillSwap is a web platform where Dokuz Eylül University members exchange skills using **time credits instead of money**. A member who teaches Python for 60 minutes earns 60 credits and can spend them on a 60-minute English lesson. The platform supports one-to-one and group sessions, reviews, referral bonuses, cancellations and admin moderation.

Term project for **CME 3401 Database Management Systems** (Fall 2026).

### Status

| Part | Status |
| --- | --- |
| ER model (15 entities, 28 relationships) | [Diagram](docs/ER%20Diagram/ER%20Diagram.svg) · [Draw.io source](docs/ER%20Diagram/ER%20Diagram.drawio) |
| Relational schema for PostgreSQL 16 (16 tables, 29 foreign keys) | [Diagram](docs/Schema/Schema.svg) · [Draw.io source](docs/Schema/Schema.drawio) |
| SQL scripts, indexes, seed data | [Demo data and walkthrough](docs/Demo_Data.md) |
| [Phase III database](docs/Phase_3_Database.md) | Setup, tests and examples for 4 triggers, 3 views, 3 cascading foreign keys and 2 procedures |
| [Phase III report](docs/Phase_3_Report.pdf) | Final database design, SQL examples, application screenshots and test results |
| Docker Compose (PostgreSQL + Adminer + backend) | Done |
| SQL query logging (`query_log` table) | Done |
| Backend API (Node.js / Express) | Implemented and tested in isolation |
| Frontend (React + Vite) | Implemented |

### Main contributors

| Member | Main work |
| --- | --- |
| Burhan Köylü | Project setup, Docker Compose, SQL schema and seed data |
| Mohammadreza Arman | ER diagram, logical relational schema, Phase II report |
| Ceyda Eriş | Express backend setup, PostgreSQL connection, REST API endpoints and SQL query logging |

### Tech

React 18 · Vite 5 · Node.js 22 · Express 4 · PostgreSQL 16 · SQL · Docker Compose · draw.io · Git / GitHub

## Getting started

Start [Docker Desktop](https://www.docker.com/products/docker-desktop/) and run commands from the repository root.

### Local configuration

For a new checkout, copy [.env.example](.env.example) to `.env` with `Copy-Item .env.example .env` (PowerShell) or `cp .env.example .env` (macOS/Linux). Keep an existing `.env` and its database settings. Never commit secrets.

- Set `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` before first startup. Use a new private password. PostgreSQL and Adminer are published on the local machine only. `POSTGRES_PORT` controls the PostgreSQL host port.
- Keep `BIND_HOST=127.0.0.1` in the root `.env` for local-only backend access. This is the default when omitted.
- Compose defaults to development. Set a private `JWT_SECRET` to keep tokens valid across restarts. Without it, development generates a new key on startup. Production requires a secret. `JWT_EXPIRES_IN` defaults to seven days. Set `CORS_ORIGIN` to the React app's exact origin to restrict development access.
- The remaining keys configure verification, credits, referrals, group pricing, cancellations, ratings and quotas. See [backend settings and API examples](backend/README.md). Domain-based auto-verification is for demos only.

### Database versions

A fresh database runs the SQL files in `db/init/` in order. When reusing an
existing volume, [apply any missing migrations](docs/Phase_3_Database.md#existing-volumes)
before starting this version of Express. The profile, request and review routes
depend on those objects. Rebuilding the container alone does not upgrade an existing database.

### First startup

```bash
docker compose up -d --build
```

PostgreSQL runs `db/init/` only on an empty data directory. Preserve existing volumes. If an older database lacks `query_log`, review [the logging schema](db/init/03_query_log.sql) before applying it separately.

Use `docker compose ps` to check service status. Adminer is at [127.0.0.1:8080](http://127.0.0.1:8080) with PostgreSQL server `db`. To update only the backend with an existing healthy database, use `docker compose up -d --build --no-deps backend`. This can download dependencies and briefly interrupt API access.

## Backend API

The base URL is `http://127.0.0.1:4000/api`. Public routes include health, rules, institutions, categories and listings. Use `POST /auth/login` and send the returned token as `Authorization: Bearer <token>` for profiles, notifications, requests, sessions, reviews, wallets, referrals and disputes. Moderation and query logs require an admin account.

SQL goes through [the database wrapper](backend/src/db.js). Even a GET such as `/api/health` writes an audit row to `query_log` when logging succeeds. Starting the API does not initialize or seed the database.

## Frontend (React + Vite)

With the Docker backend running on `http://127.0.0.1:4000`, start the Vite development server in a separate terminal:

```bash
cd frontend && npm install && npm run dev
```

*(In Windows PowerShell with restricted script execution policies, use `npm.cmd install` and `npm.cmd run dev`.)*

Open **[http://127.0.0.1:5173](http://127.0.0.1:5173)**. Vite proxies `/api` requests directly to `http://127.0.0.1:4000` with zero CORS configuration required. To build static production assets into `frontend/dist/`, run `npm run build` inside `frontend/`.

The Campus interface uses locally served Manrope and DM Serif Display fonts under their included Open Font Licenses. The decorative graduation photo is from [Unsplash](https://images.unsplash.com/photo-1541339907198-e08756dedf3f).

## Isolated backend tests

With PowerShell, a local `postgres:16-alpine` image and a local backend image containing matching dependencies, run the following. Replace the image tag with yours if needed.

```powershell
./backend/tests/run.ps1 -Image campus-skillswap-backend:latest
```

The runner mounts current source and tests read-only, runs SQL checks and Node tests against temporary PostgreSQL storage in RAM, and stops its own test database. It never pulls images. Add `-Trigger on_first_completed_session` to test the alternate referral policy.

## Project structure

```text
campus-skillswap/
├── docs/               # Reports, ER diagram, schema
├── db/
│   ├── init/           # SQL scripts run on first PostgreSQL start
│   └── queries/        # Test and report queries
├── backend/            # Node.js + Express API (query logging in src/db.js)
├── frontend/           # React + Vite web client (proxies /api to :4000)
├── docker-compose.yml  # PostgreSQL + Adminer + backend
└── .env.example        # Environment variable template
```
