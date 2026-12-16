# Architecture

How the system is built, how a request travels through it, and how its main algorithms work. Every file in
`backend/src`, `admin-web/src` and `mobile-flutter/lib` starts with a comment that says what it is for and
what it talks to; this page is the map that connects them. Why things are the way they are is in
[DECISIONS.md](DECISIONS.md); the measures K1–K7 in detail are in [measurements.md](measurements.md).

![Architecture](diploma/latex/Figures/architecture.png)

## 0. Repository map and how to run it

| Folder / file | What it is |
|---|---|
| `backend/` | The API (NestJS). `src/main.ts` starts it, `src/app-config.ts` is the request pipeline shared with the HTTP specs, `src/migrations` builds the database. |
| `admin-web/` | The web app (React + Vite). `src/App.tsx` lists every route; `src/services/` is the only code that calls the API. |
| `mobile-flutter/` | The phone app (Flutter). `lib/main.dart` → `lib/app_router.dart` → `lib/screens/`. |
| `docker-compose.yml` (+ `.dev.yml`) | Local stack: PostgreSQL, the API from source, pgAdmin. |
| `docker-compose.test.yml` | A throw-away PostgreSQL for the use-case tests. |
| `docker-compose.prod.yml` | Production on one machine (`productivity-*-prod` containers: API, web/nginx, PostgreSQL, Redis, backups, watchdog, Prometheus, Grafana). Never started from a development checkout; see [DEPLOY.md](DEPLOY.md). |
| `scripts/` | Verification (`verify.ps1`, `verify-live.ps1`, `runtime-smoke.ps1`, `mobile-verify.ps1`), attachment backups, the public tunnel (`start-public.ps1`). |
| `monitoring/` | Prometheus and Grafana configuration for the production stack. |
| `.github/workflows/ci.yml` | CI on pull requests and pushes to main: backend, web and mobile tests and lint, migration check, builds, dependency audit, browser tests, a live-API job and a check of the production compose file. |
| `docs/` | This documentation ([README.md](README.md) is its map); `docs/diploma/` is the thesis. |

Run everything locally (details: [BACKEND_DEV_SETUP.md](BACKEND_DEV_SETUP.md), [../README.md](../README.md),
[../mobile-flutter/README.md](../mobile-flutter/README.md)):

```bash
cd backend && npm run db:up && npm run migration:run && npm run seed && npm run start:dev   # API on :3000/api
cd admin-web && npm run dev                                                               # web on :3001, /api proxied to :3000
cd mobile-flutter && flutter run --flavor dev --dart-define=API_BASE_URL=http://10.0.2.2:3000/api
```

Ports: 3000 API and 3001 web in development; production publishes 3100 (API) and 3101 (web). From Git Bash,
prefix `docker compose ... build` with `MSYS_NO_PATHCONV=1`, otherwise a value such as `/api` is rewritten to a
Windows path.

## 1. Parts

| Part | Folder | Technology | Role |
|---|---|---|---|
| API | `backend/` | NestJS 11, TypeORM, PostgreSQL | All rules and all data. The only part that writes to the database. |
| Web app | `admin-web/` | React 18, Vite, Tailwind, i18next | Managers and administrators: planning, 5S setup, reports, settings. Has a demo workspace that needs no server. |
| Mobile app | `mobile-flutter/` | Flutter, Provider, Dio | Employees on the floor: today's work, audits, red tags, ideas, gemba, check-ins. Works offline. |
| Thesis | `docs/diploma/` | LaTeX, Python (matplotlib, python-pptx) | The diploma text, its figures and the review decks, generated from the code's own results. |
| Deployment | `docker-compose*.yml`, `scripts/` | Docker Compose, nginx, Cloudflare Tunnel | Production on one machine; see [DEPLOY.md](DEPLOY.md). |

The three clients and the API share no code. Where a rule must run on both sides (an audit's score, when a
zone is due), it is written twice and each copy names the other; the server's copy decides.

## 2. Backend

### 2.1 Modules

| Module | Folder | Contents |
|---|---|---|
| `AppModule` | `src/app.module.ts` | Configuration, database, rate limit, the global idempotency and audit-log interceptors. |
| `AuthModule` | `src/auth` | Register, login, refresh, password reset, invitations, JWT strategy. |
| `UsersModule`, `OrganizationsModule` | `src/users`, `src/organizations` | Team members, roles, the organisation's settings. |
| `OperationsModule` | `src/operations` | Everything the product does: projects, tasks, work logs, 5S, audits, ideas, gemba, check-ins, reports, SUS, notifications, attachments. |
| `AuditModule` | `src/audit` | The change history (audit log) and its retention. |
| shared | `src/shared` | Roles and permissions, errors, guards, interceptors, idempotency, mail, metrics, config validation. |

Inside `operations`, files follow one pattern:

- `*.controller.ts` - routes only; every route declares the permission it needs.
- `*.service.ts` - the rules and the database work for one area.
- plain `*.ts` without a suffix (`audit-score.ts`, `monthly-measurements.ts`, `layout-merge.ts`, `sus.ts`...) -
  **pure functions** with no database or Nest dependency. The algorithms live here, and each has a
  `*.spec.ts` next to it.
- `entities/` - one TypeORM entity per table; `dto/` - request bodies with validation.

### 2.2 A request, start to end

```
HTTP ─► ThrottlerGuard (rate limit)
     ─► JwtAuthGuard or OperationsAuthGuard   who is calling (token → user, organisation)
     ─► PermissionsGuard                       may this role do 'area:action'? (shared/roles.ts)
     ─► ValidationPipe                         body and query against the DTO
     ─► IdempotencyInterceptor                 a repeated Idempotency-Key gets the first answer
     ─► AuditLogInterceptor                    successful writes are recorded
     ─► Controller ─► Service ─► OrganizationScope (row must belong to the caller's organisation)
                               ─► TypeORM ─► PostgreSQL
     ◄─ TransformInterceptor ({ data }), LoggingInterceptor, MetricsInterceptor, HttpExceptionFilter (errors as codes)
```

Errors are never free text: services throw `apiError(ErrorCode.X)` (`shared/errors`), and the clients turn
the code into a message in the user's language.

### 2.3 Scheduled jobs

| Job | When | File | Does |
|---|---|---|---|
| `daily-work-reminder` | every hour | `operations/daily-reminder.service.ts` | Sends each organisation its morning reminder when its local time reaches `REMINDER_HOUR` (default 8). |
| `monthly-report-close` | every hour at :15 | `operations/report-archive.service.ts` | Closes the previous month on the organisation's close day. |
| `five-s-audit-due` | daily 06:00 | `operations/audit-scheduler.service.ts` | Raises tasks for 5S audits that have fallen due. |
| `idempotency-key-expiry` | every hour at :40 | `shared/idempotency/idempotency.service.ts` | Deletes keys older than 24 hours. |
| `audit-log-retention` | daily 03:00 | `audit/audit-retention.service.ts` | Deletes audit-log entries past the retention period. |
| `pin-reminder` | daily 08:00 | `operations/notes.service.ts` | Reminds each author of the pinned notes whose day has come, once. |
| `certificate-expiry` | daily 08:30 | `operations/certificate-reminder.service.ts` | Reminds owners of certificates that end soon. |
| `approval-follow-up` | daily 09:00 | `operations/approvals.service.ts` | Reminds deciders of unanswered requests, then escalates them. |
| `month-report-mail` | daily 09:00 | `operations/month-report-mail.service.ts` | Mails each manager the previous month's report once, in the month's first five days. |
| `credit-award` | 1st of the month 09:20 | `operations/development.service.ts` | Awards the development credits earned in the previous month. |

Times are the server's clock unless the job says otherwise: `daily-work-reminder` and `monthly-report-close`
work on each organisation's own clock; the others follow the container's time zone (UTC in the Docker images).
To list the jobs from the code: `grep -rn "@Cron(" backend/src`.

### 2.4 Database

The tables are built by the migrations in `src/migrations` (count them with `ls backend/src/migrations`; files named
`*Runtime*` or `*Operations*` - a file named otherwise is never loaded, and `schema-coverage.spec.ts` fails on one; the two
`1700000000000*` files are legacy and are never run). Every operations table has `organizationId`, and every
query is filtered by it. Schema changes are always a new migration; `npm run migration:check` fails when the
entities and migrations disagree.

![ER diagram](diploma/latex/Figures/er.png)

## 3. Web app

```
main.tsx ─► App.tsx (routes, lazy pages) ─► pages/*Page.tsx ─► components/<area>/*
                                         └► services/*.service.ts ─► services/api.ts ─► API
contexts/: AuthContext (who is signed in), ThemeContext, NotificationContext (toasts)
i18n/: mn (default) and en; every visible string is a key, never text in a component
```

- **One page per route** (`App.tsx` lists them). Each page file's header names its path.
- **Services** are the only code that calls the API. `api.ts` holds the access token **in memory only**; a
  reload gets a new one through the HttpOnly refresh cookie, and concurrent 401s share one refresh.
- **Pure modules** (`components/*/*.ts` without JSX: `taskCompletion`, `weeklyMeasurements`, `auditAnswers`,
  `holdingRules`...) do the calculations; components only draw.
- **Demo workspace**: a flag in `sessionStorage` (`demoSession`) makes services answer from local demo data
  (`demoPlanStore`, `demoGuidelineContent`), so the app can be shown without a server.

## 4. Mobile app

```
main.dart ─► app_router.dart ─► screens/*_screen.dart ─► providers/*_provider.dart ─► services/api_service.dart ─► API
                                                                  ├► services/outbox.dart      writes waiting for a network
                                                                  └► services/read_cache.dart  last reads, for offline viewing
```

- **Outbox**: a write that gets no answer (no network, timeout, lost reply) is kept with its
  `Idempotency-Key` and sent again when the network returns. The key is made *before* the first send, so a
  write that reached the server but lost its answer is not saved twice (found by the network-drop test).
- **Read cache**: each screen keeps what it last read and shows it, with its time, when there is no network.
  It is one person's view and is emptied when the signed-in person changes; the outbox is not.
- All text is in `utils/phase_one_strings.dart` (mn and en).

## 5. Algorithms

| Algorithm | Where | In one sentence |
|---|---|---|
| Permissions | `shared/roles.ts` | One table maps each role to its permissions; a role may only grant roles strictly below its own. |
| Audit score | `operations/audit-score.ts` (+ web `auditAnswers.ts`, phone `five_s_model.dart`) | Score questions earn their value, yes/no earn 1 for yes, text earns nothing; the server recomputes the client's number. |
| Audit schedule and tiers | `operations/audit-schedule.ts`, `audit-tiers.ts` | A zone is due at its last audit plus its frequency, on the organisation's calendar; tiers (operator daily, supervisor weekly, manager monthly) apply to every zone. |
| Fix verification (PDCA Check) | `operations/improvement-verification.ts` | A closed fix is verified by the next audit of the same zone: verified ≥ 85, improved, not improved, or awaiting re-audit. |
| Task completion month | `operations/task-completion.ts` | A task belongs to the month it was *finished* in, on the organisation's clock, not to its current status. |
| K1–K6 | `operations/monthly-measurements.ts`, `weekly-measurements.ts` | Each measure is value / numerator / denominator / excluded; weeks reuse the month function over Monday–Sunday ranges. |
| Month close | `operations/report-archive.service.ts`, `organization-clock.ts` | On the close day the previous month's report is frozen; later edits cannot change a reported month. |
| Floor-plan merge | `operations/layout-merge.ts` | Saving the plan keeps what the floor wrote meanwhile: later dates win, closed tags stay closed, unseen new tags are kept. |
| Idempotency | `shared/idempotency/` | (user, key) is unique; the first answer is stored and replayed; a key reused for another request is refused. |
| Work documents and review (M2) | `operations/deliverables.ts` | Files on a task are kept as versions; none → submitted → approved (locked, task done) or returned with a reason → submitted again; nobody reviews their own work; files are frozen while under review. |
| Workload (M12) | `operations/workload.ts` (+ web mirror `components/workload/workload.ts`) | Remaining hours of open work due within 7 days against a 40-hour week; before assigning, each candidate's load with the task added and warnings (over a week, 3+ unfinished, late work). Advises, never blocks. |
| Approval matrix (M1) | `operations/approvals.ts` | One flow for every "somebody asks, somebody else decides": submitted → approved (the change is made then) or returned with a reason, or cancelled; nobody decides their own; unanswered requests are reminded, then escalated. |
| Approval steps (M5, M7) | `operations/approvals.ts` (`chainFor`, `isLastStep`) | Each request type has its own chain of deciders; a request passes from stage to stage and is only carried out at the last; each stage has its own reminder clock, so a slow first stage does not make the second look late. |
| Assignment history (M1, M13) | `operations/assignment-history.ts` | Every change of position, department or team is kept as a line (from, to, who, why, when); read back as a timeline per field with from–to dates. Labels are kept as they read at the time, so a later rename does not rewrite the past. |
| Project templates, trash (M2) | `operations/project-templates.ts`, `trash.ts` | A project's phases, steps and checklists are saved as its shape, with dates as days after its start; applying one moves them to the new start. Who did the work and what was done are never copied. Deleting stays soft, and an item can be restored for 30 days. |
| Project plan (M2) | `operations/project-plan.ts` | Phases hold ordered steps; a step waiting for another cannot finish before it; progress is finished steps over all. |
| Skills, grades, careers (M4, M5, M7) | `operations/skills.ts`, `jobs.ts`, `career.ts` | Gap = level needed − level held; a grade is six weighted factors (1–5) → G1–G5; a target position's requirements are each met or not, and all met opens a promotion request. |
| Performance (M6) | `operations/performance.ts` | Achievement by method (higher, lower, range, milestone, rating), capped, weighted; the period score suggests a 1–5 rating. Workload and stress are never read. |
| Credits (M8) | `operations/development.ts` | An append-only ledger: earned once per reason and period from the records, spent by approved request, reversed by another line, expiring. |
| Certificates, CV file (M4) | `operations/credentials.ts`, `cv-file.ts` | A certificate is ended, ending within 30 days, valid, or without an end; reminders before the end. A CV file (PDF or Word only) is the owner's: one kept, private to the owner and people managers, every other reader audit-logged; the general attachment routes refuse it. |
| Job description template (M5) | `operations/job-description.ts` | The organisation's headings, cleaned and unique; a new description starts from them; a heading counts only at the start of a line. |
| Monthly report mail (M10) | `operations/month-report-mail.ts` | Sent in the first five days of a month, one notification per manager and month, so a server that was down on the 1st still sends it, and running every morning sends it once. |
| Organisation map (M13) | `operations/org-structure.ts` (+ web `components/people/simulate.ts`) | Branch → department → team → person, each coloured by its people's workload; project teams are whoever has open work in an open project; moves are tried on a copy first. |
| Monitoring and evaluation (M15) | `operations/indicator-math.ts`, `me-framework.ts`, `productivity-accounts.ts`, `national-benchmark.ts` | Index against the baseline, trend or growth forecast level-shifted to the last actual, status against the baseline-to-target path, weighted composite, gap index, OLS with p-values (12+ months), output per hour by department against the sector's national productivity. |
| Edit conflicts (offline) | `shared/concurrency/expected.ts` | A client that may be behind sends the fields it saw (`X-Expected`); if somebody changed one of those fields meanwhile, the write is refused with `EDIT_CONFLICT`. |
| SUS (K7) | `operations/sus.ts` | Odd items score answer − 1, even items 5 − answer, sum × 2.5; totals only, and only from three respondents. |

## 6. Tests

| Level | Command | Where |
|---|---|---|
| Backend unit and HTTP | `cd backend && npm test` | `src/**/*.spec.ts` |
| Use-case acceptance (real PostgreSQL) | `cd backend && npm run test:uc` | `test/use-cases/` |
| Web | `cd admin-web && npm test` | `src/**/*.test.ts(x)` |
| Browser | `cd admin-web && npx playwright test` | `e2e/` |
| Mobile | `cd mobile-flutter && flutter test` | `test/` |
| All, into docs/RESULTS.md | `cd backend && npm run results` | `backend/scripts/results.ts` |
