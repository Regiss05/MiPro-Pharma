# MiPro-PHARMA

Pharmacy management system. Stack: Next.js (React), Node.js/Express, PostgreSQL, Redis, Nginx, Docker.

## Run
```
cp .env.example .env        # set POSTGRES_PASSWORD and JWT_SECRET (openssl rand -hex 48)
docker compose up -d --build
```
Open http://localhost. The first visit shows the setup screen: the pharmacy chooses its name, address,
logo and brand color and creates the administrator account. Admins add staff in Settings.

## Layout
- `backend/db/schema.sql` PostgreSQL schema (loaded on first start; audit_log is append-only via trigger)
- `backend/src/lib.js` DB pool, transactions, RBAC permissions, audit helper, FEFO stock engine
- `backend/src/routes.js` REST API: auth, settings, users, catalogue, lots/stock, purchasing, sales, cash, dashboard, audit
- `frontend/` Next.js app (login/setup, dashboard, POS, catalogue, stock, purchasing, cash, audit, settings)
- `nginx/default.conf` routes `/api` to the backend and everything else to the frontend
- `scripts/backup.sh` daily pg_dump with 14-day retention (add to cron)

## Roles
admin, pharmacist, cashier, stock_manager, accountant. Permissions are in `PERMS` in `backend/src/lib.js`.

## Production notes
- Put TLS in front (certbot with Nginx, or a Cloudflare/host proxy); only expose ports 80/443.
- Keep `.env` out of git. Schema changes after first start need a migration tool (e.g. node-pg-migrate).
- Redis is used for login lockout (5 failed attempts, 15 minutes).

## Not built yet
Patients and prescriptions, controlled-drug register, refunds/cancellations, customer credit accounts,
supplier invoices, expenses and accounting reports, inter-pharmacy transfers, promotions/loyalty,
alerts and notifications, mobile app, automated tests.
