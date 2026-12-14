# Campus SkillSwap

Campus SkillSwap is a web platform where Dokuz Eylül University members exchange skills using **time credits instead of money**. A member who teaches Python for 60 minutes earns 60 credits and can spend them on a 60-minute English lesson. The platform supports one-to-one and group sessions, reviews, referral bonuses, cancellations and admin moderation.

Term project for **CME 3401 Database Management Systems** (Fall 2026).

### Status

| Part | Status |
| --- | --- |
| ER model (15 entities, 28 relationships) | Done |
| Relational schema for PostgreSQL 16 | Done |
| SQL scripts, indexes, seed data | Done |
| Docker Compose (PostgreSQL + Adminer + backend) | Done |
| SQL query logging (`query_log` table) | Done |
| Backend API (Node.js / Express) | In progress: project skeleton, database connection |
| Frontend (React) | Planned |

### Main contributors

| Member | Main work |
| --- | --- |
| Burhan Köylü | Project setup, Docker Compose, SQL schema and seed data |
| Mohammadreza Arman | ER diagram, logical relational schema, Phase II report |
| Ceyda Eriş | Express backend setup, PostgreSQL connection, REST API endpoints and SQL query logging |

### Tech

PostgreSQL 16 · SQL · Docker Compose · draw.io · Git / GitHub

## Getting started

### Requirements

- **Docker Desktop:** [docker.com](https://www.docker.com/products/docker-desktop/). Open it and wait until it is ready before running the commands.

### 1. Create the `.env` file

Copy the template in the project root:

- **Windows (PowerShell):** `Copy-Item .env.example .env`
- **macOS / Linux:** `cp .env.example .env`

> Make sure the file name is exactly `.env` (no `.txt` at the end). Otherwise Docker cannot read the environment variables.

### 2. Start the database

```bash
docker compose up -d --build
```

On the first run, PostgreSQL runs the `.sql` files in `db/init/` in alphabetical order and creates the tables and sample data.

### 3. Check the setup

1. Run `docker compose ps`. `skillswap_db` (`healthy`) and `skillswap_adminer` should be `Up`.
2. Open **[http://localhost:8080](http://localhost:8080)** and log in with the values in your `.env` file (System: `PostgreSQL`, Server: `db`, Database: `campus_skillswap`).
3. Open the `institution` table and choose **Select data**. If you see `Dokuz Eylül University`, the database is ready.
4. Open **[http://localhost:4000/api/health](http://localhost:4000/api/health)**. You should see `"database":"connected"`.

> **Already started the database before?** `db/init/` scripts only run on an empty database, so `query_log` will be missing. Reset once: `docker compose down -v`, then `docker compose up -d --build`.

### Useful Docker commands

- Stop the system (data is kept): `docker compose down`
- Reset the database and re-run the SQL files in `db/init/`: `docker compose down -v` then `docker compose up -d`
- Follow the database logs: `docker compose logs -f db`

## SQL query logging

The course requires every SQL query run by the application to be recorded with its execution timestamp. All backend queries go through `query()` or `withTransaction()` in `backend/src/db.js`, which insert one row per statement into the `query_log` table (`db/init/03_query_log.sql`): SQL text, parameters, execution time, duration, row count and success or error. New routes only need to use these two functions to be logged automatically.

Check it in Adminer after opening `/api/health` or `/api/categories`:

```sql
SELECT * FROM query_log ORDER BY log_id DESC;
```

## Project structure

```text
campus-skillswap/
├── docs/               # Reports, ER diagram, schema
├── db/
│   ├── init/           # SQL scripts run on first PostgreSQL start
│   └── queries/        # Test and report queries
├── backend/            # Node.js + Express API (query logging in src/db.js)
├── frontend/           # Frontend (coming)
├── docker-compose.yml  # PostgreSQL + Adminer services
└── .env.example        # Environment variable template
```
