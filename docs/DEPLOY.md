# Deploy (short version)

These steps deploy the production stack with Docker Compose: PostgreSQL 15, the NestJS API, and the web app behind nginx. [DEPLOYMENT_RUN.md](DEPLOYMENT_RUN.md) is the full walkthrough. It shows the output of every step and lists what went wrong on the first run. Every command below exists in this repository. The file and npm-script names were checked when this page was written.

## 1. Settings

```bash
cp .env.production.example .env.production   # never commit it; .gitignore excludes it
```

Fill in every `replace-with-...` value. Generate each secret separately:

```bash
node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"
```

| Variable | Required | Meaning |
|---|---|---|
| `DB_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET` | yes | Long, random and different from each other. In production the API refuses to start with a weak or short `JWT_SECRET` (it must be at least 32 characters). |
| `DOMAIN` | for a public server | The address people open, for example `buteemj.mpo.mn`. The `https` profile gets its certificate; `APP_BASE_URL` and `CORS_ORIGINS` follow from it when they are empty. |
| `BIND_ADDRESS` | no | `127.0.0.1` on a server open to the internet: the web, API, Redis and monitoring ports then answer only on the machine itself. Without it they answer on every address, and Docker opens them past `ufw`. |
| `DB_PORT` | yes | The host port for PostgreSQL. It is bound to loopback only. Choose another port if 5432 is already in use. |
| `VITE_API_URL` | yes | Normally `/api`. It is built into the web bundle, so changing it means rebuilding `admin-web`. The web app keeps its session in a `SameSite=Strict` cookie, so the API must be on the same site as the web app (the `/api` proxy does this); on another site, people would be signed out every hour. |
| `CORS_ORIGINS` | without `DOMAIN` | The origin the web app is served from. It only matters when the app and the API are on different hostnames. |
| `APP_BASE_URL` | for email links, without `DOMAIN` | For example `https://app.example.com`. Invitation and password-reset emails carry links built from it. Without it, the email contains only a bare code. |
| `MAIL_TRANSPORT` | no | `log` (the default) only logs the recipient and subject and sends nothing. `smtp` sends real email. With `log`, a member who forgot their password gets no email: an administrator opens **Members**, presses **Reset link** on that member’s row, and hands the one-time link over in person. The link expires after one hour and works once. |
| `MAIL_FROM`, `SMTP_HOST` | when `smtp` | If either is missing, the API refuses to start with `MAIL_TRANSPORT=smtp`. |
| `SMTP_PORT`, `SMTP_SECURE` | no | Port 587 upgrades the connection to TLS; a server that offers none is not given the password. Port 465 uses TLS from the start. `SMTP_SECURE` overrides the choice. |
| `SMTP_USER`, `SMTP_PASSWORD` | no | Leave both empty for an unauthenticated relay on your own network. |
| `RATE_LIMIT_TTL_MS`, `RATE_LIMIT_LIMIT` | no | How often one person may call one endpoint; a request without a valid token is counted by its address. Signing in is limited to 10 tries a minute per account and address. `forgot-password` (5 per minute) and `reset-password` (10 per minute) have their own, tighter limits. |

Check that Compose can read the file:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml config > /dev/null
```

## 2. Build and start

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml build
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --wait
```

From Git Bash, put `MSYS_NO_PATHCONV=1` in front of every `docker compose` command (`MSYS_NO_PATHCONV=1 docker compose ... build`). Without it Git Bash turns `VITE_API_URL=/api` into `C:/Program Files/Git/api` on the way to Docker, and the web would send every request there; the web build now stops with that message instead (`admin-web/apiUrlCheck.ts`). PowerShell does not convert paths.

`DB_MIGRATIONS_RUN=true` is the Compose default, so migrations are applied when the API starts. To apply them by hand from `backend` with the production database settings, run `npm run migration:run`. To undo the last one, run `npm run migration:revert`.

These services are optional and are switched on with `COMPOSE_PROFILES` in `.env.production` or `--profile`: `https` (the certificate of `DOMAIN` and ports 80 and 443, `proxy/Caddyfile`), `cache` (Redis), `backup` (scheduled `pg_dump` and attachments archive, both proved restorable every day; see POSTGRES_BACKUP_RESTORE.md) and `monitoring` (Prometheus and Grafana).

### The domain

The stack runs on any Linux or Windows machine with Docker; nothing in it knows which. For a public address:

1. The server has a public IP address, and ports 80 and 443 reach it (firewall, router).
2. Whoever manages the DNS adds an `A` record: the subdomain, pointing at that address. Nothing else in the zone changes.
3. `DOMAIN` is that name, `COMPOSE_PROFILES` contains `https`, and `up -d` is run. Caddy fetches the certificate within a minute; `docker logs productivity-https-prod` says why if it does not. Add the DNS record first: Let's Encrypt limits failed tries.

A server without a public address leaves `https` out and uses a tunnel (`scripts/start-public.ps1`) or the organisation's own proxy, sent to `WEB_PORT`.

### E-mail

After filling in the `SMTP_*` settings and `MAIL_TRANSPORT=smtp`, send one message. It names the setting to look at when it fails:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml -p productivity-prod exec backend node dist/cli/mail-test somebody@example.com
```

If it lands in spam, the domain's SPF and DKIM records do not cover the mail server; the mail provider's panel shows them.

## 3. First organisation

You have two options:

- open the web app and register. Whoever registers owns the new organisation. Others then join through **People → Invite**, one at a time or from a CSV or Excel file;
- or seed one from `backend` with `npm run seed`. See DEPLOYMENT_RUN.md §5 for the database settings the seed needs on the command line.

Several organisations can share one server. The operator lists them, and closes or reopens one, or gives it a new owner (OPERATIONS.md §4), from the backend container; nothing is deleted, and a suspended organisation's people are refused from their next request:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml -p productivity-prod exec backend node dist/cli/organizations list
docker compose --env-file .env.production -f docker-compose.prod.yml -p productivity-prod exec backend node dist/cli/organizations suspend <id>   # or: resume <id>
```

## 4. Check

From `backend`, with `SMOKE_API_URL` pointing at the deployment:

```bash
npm run smoke:api            # reads only; SMOKE_WRITES=true also writes, so use it only on a throwaway database
```

`npm run attachments:check` reports any attachment record whose file is missing from storage.

## 5. Test results and measurements

From `backend`:

| Command | What it does |
|---|---|
| `npm test` | Backend unit and HTTP tests |
| `npm run test:uc` | Acceptance tests for UC-01 … UC-22. Needs a PostgreSQL it can write to (`DB_*`). |
| `npm run bench` | p50/p95 latency on 50 users and 10,000 records. Use a throwaway database (`DB_DATABASE=pp_bench`). |
| `npm run results` | Writes [RESULTS.md](RESULTS.md) from the real output of every suite |
