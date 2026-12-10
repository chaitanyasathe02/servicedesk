# ServiceDesk: how everything fits together (end of Phase 2)

Read this first when coming back to the project. Detail lives in:
- `docs/api-phase2.md`: every API endpoint and who may call it
- `docs/decision-log.md`: every decision and why
- `AGENTS.md`: the project rules

## 1. The big picture

```
 Browser (http://localhost:5173)
   │  React app: login, org picker, users, machines, assignments, edit user, my account
   │  calls /api/...  (Vite dev server forwards them to port 3000)
   ▼
 NestJS API (http://localhost:3000/api)
   │  1. Checks the login token        (auth)
   │  2. Loads the user from MySQL     (every request; never trusts the browser)
   │  3. Checks permissions            (common/scope.ts + services)
   │  4. Reads or writes data          (TypeORM)
   │
   ├──► MySQL 8.4 in Docker (127.0.0.1:3307)
   │       servicedesk       ← your dev data
   │       servicedesk_test  ← wiped and rebuilt by every test run
   │
   └──► DashboardDataProvider (machines and orders)
           Today:  MockDashboardDataProvider (machine_references table + fake orders)
           Later:  the real 24buy7 dashboard; only this one class changes
```

## 2. Folders

```
servicedesk/
├─ AGENTS.md              project rules (read by you and by Claude)
├─ docker-compose.yml     MySQL 8.4: utf8mb4, UTC, port from .env, named volume, healthcheck
├─ docker/mysql/init.sql  creates the servicedesk_test database on first start
├─ .env                   your local secrets (never committed)
├─ .env.example           template with every setting (committed)
├─ .gitattributes         LF line endings everywhere
├─ package.json           shortcut scripts: db:up, dev:api, dev:web, seed, test:e2e …
├─ docs/                  this file, API contract, decision log
├─ backend/               NestJS API
└─ frontend/              React website
```

### Backend (`backend/src`)

| Folder / file | What it does |
|---|---|
| `main.ts`, `configure-app.ts`, `app.module.ts` | Starts the app: `/api` prefix, input validation, error format, CORS, wires all modules together |
| `config/env.validation.ts` | Reads `.env` and refuses to start if a setting is missing or invalid |
| `database/` | Database connection settings, and `migrations/` (every schema change, as code) |
| `common/scope.ts` | **All permission rules in one place** (master or not, who may create or edit whom, assignment rules, which organization a list may show) |
| `common/` (others) | Login guard, role guard, current-user decorator, error filter, pagination, safe user output (`public-user.ts`, which never includes password hashes), input clean-up |
| `auth/` | Login, refresh, logout, "who am I", login rate limit, daily cleanup of old refresh tokens |
| `organizations/` | List and search organizations (with their admins), view one, create one (24buy7 Admin only) |
| `users/` | List, view, create, edit users with every guardrail; current-password check for your own password |
| `machines/` | `DashboardDataProvider` interface, the mock version, machine list, detail and orders endpoints |
| `assignments/` | Assign a refiller to a machine, end an assignment (never deleted), list them |
| `seed/` | Demo data: 24buy7, Grabbit Demo and 12 more organizations, users, machines, assignments |

Each feature folder follows the same pattern:
- **controller:** HTTP only, kept thin
- **service:** business rules and permission checks
- **dto:** validated input
- **entity:** a table definition

### Backend tests (`backend/test`), 67 tests

| File | Proves |
|---|---|
| `auth.e2e-spec.ts` | Login works and fails correctly, no password hash leaks, refresh rotates, logout revokes |
| `throttle.e2e-spec.ts` | 6th login attempt in a minute gets 429 |
| `access.e2e-spec.ts` | Cross-organization access fails, guardrails, refillers see only assigned machines, pagination, org picker data |
| `director.e2e-spec.ts` | Only the Director grants 24buy7 Admin, no Directors in the app, self-service rules, current-password check |
| `refresh-cleanup.e2e-spec.ts` | Old login tokens are deleted, recent ones kept |
| `scope.spec.ts` | Unit tests of the rules in `scope.ts` |

### Frontend (`frontend/src`)

| Folder / file | What it does |
|---|---|
| `api/client.ts` | Every call to the API. The login token is kept **in memory only**; on a 401 it refreshes once and retries |
| `api/endpoints.ts`, `api/types.ts` | One typed function per API endpoint, and the data shapes |
| `auth/AuthContext.tsx` | Who is signed in, login and logout, plus UI copies of the permission rules (to hide buttons; the server still decides) |
| `org/` | Which organization is selected (remembered in the browser) |
| `components/` | Layout (top bar), OrganizationPicker, OrganizationInfoBar, Pagination, MachineRefillers, MachineOrders, ErrorMessage |
| `pages/` | Login, Users, New user, Edit user, My account, Machines, Machine detail, Assignments |
| `utils/format.ts` | Dates (en-IN) and ₹ amounts |

## 3. Database

All tables use `utf8mb4`, store times in UTC, and use UUIDs (`char(36)`) as ids. They're created only by migrations.

```
organizations 1 ──── * users 1 ──── * refresh_tokens
      │                  │
      │ 1                │ 1 (refiller)      1 (assigned_by)
      │                  │                    │
      * machine_references  ◄─(machine_code)─ * refiller_machine_assignments
```

### `organizations`
| Column | Notes |
|---|---|
| id | primary key |
| name | indexed (picker search) |
| is_parent | **true only for 24buy7.** Together with role ADMIN or DIRECTOR this gives master scope. The API can never set it. |
| created_at, updated_at | |

### `users`
| Column | Notes |
|---|---|
| id | primary key |
| email | **unique**, login identifier, lowercased, `+tag` kept |
| password_hash | bcrypt, never returned by the API |
| full_name | |
| organization_id | → organizations. Cannot be changed through the API |
| role | DIRECTOR, ADMIN, MANAGER, STAFF, REFILLER |
| is_active | false = cannot sign in (checked on every request) |
| created_at, updated_at | index on (organization_id, full_name) for the users list |

### `refresh_tokens`
| Column | Notes |
|---|---|
| id, user_id | → users (deleted with the user) |
| token_hash | HMAC of the random token. The real token exists only in the browser's httpOnly cookie |
| expires_at | 7 days. Indexed for the daily cleanup |
| revoked_at | set on logout, refresh (rotation), password change, deactivation |
| created_at | |

### `machine_references` (mock, stands in for the 24buy7 dashboard)
| Column | Notes |
|---|---|
| id, organization_id | owning organization |
| machine_code | **unique**, e.g. 30089 |
| display_name, location, created_at | |

### `refiller_machine_assignments`
| Column | Notes |
|---|---|
| id | |
| user_id | the refiller |
| organization_id | must equal both the refiller's and the machine's organization |
| machine_code | deliberately **no** foreign key, because real machines will live in the dashboard |
| assigned_at, assigned_by | who assigned and when |
| ended_at | NULL = active. Ending never deletes the row (history) |
| active_key | filled by MySQL: `user_id:machine_code` while active, NULL once ended. **Unique**, so only one active assignment per refiller and machine, even under simultaneous requests |
| | index on (organization_id, assigned_at) for the list |

### Bookkeeping tables
- `migrations`: which migrations have run.
- `typeorm_metadata`: the formula behind `active_key`.

### Migrations so far
1. `InitialSchema`: the five tables.
2. `UniqueActiveAssignment`: the `active_key` column and its unique index.
3. `ListIndexes`: indexes for organizations, users, refresh_tokens, assignments.

## 4. How a request is checked (example: Grabbit manager asks for 24buy7's users)

1. The browser sends `GET /api/users?organizationId=<24buy7 id>` with `Authorization: Bearer <token>`.
2. **JWT check:** is the token signed by our secret and not expired? If not → 401. The token contains only the user id.
3. **Fresh user load** from MySQL, with their organization. If inactive → 401.
4. **Scope:** `resolveListOrganization()` sees a non-master asking for another org → **403**.
5. If they had asked for one 24buy7 user by id, they would get **404** instead, so the API doesn't reveal that the user exists.

## 5. Login and sessions

| Item | How it works |
|---|---|
| Access token | JWT, 15 minutes, kept in browser memory |
| Refresh token | Random, 7 days, kept in an httpOnly cookie (`sd_refresh`, JavaScript can't read it). Only a hash is stored in the database |
| Refresh | Each refresh **replaces** the refresh token (rotation). An old copy stops working |
| Logout, password change, deactivation | Revoke the refresh tokens |
| Login rate limit | 5 attempts per minute per IP (`THROTTLE_LIMIT`) |
| Cleanup | Tokens expired or revoked more than 30 days ago are deleted at startup and daily |

## 6. Who can do what (summary)

| | 24buy7 Director | 24buy7 Admin | Client Admin / Manager | Staff | Refiller |
|---|---|---|---|---|---|
| See organizations | all (picker) | all (picker) | own | own | own |
| See users | all | all | own org | own org | self |
| Create or edit users | **only 24buy7 Admins** | everyone except 24buy7 Admins and Directors | own org | – | – |
| Machines | all | all | own org | own org | assigned only |
| Assign refillers | view | any org | own org | – | view own |
| Create organizations | – | ✔ | – | – | – |
| Own name and password | ✔ | ✔ | ✔ | ✔ | ✔ (needs current password) |

Directors are created only by the setup or seed script.

## 7. Start, stop, test

```
npm run db:up            # start MySQL (data persists in the Docker volume)
npm run migration:run    # apply any new migrations
npm run seed             # demo data (safe to repeat)
npm run dev:api          # API on :3000 (wait for "successfully started")
npm run dev:web          # website on http://localhost:5173
npm run test:e2e         # 67 tests on servicedesk_test
npm run db:down          # stop MySQL (data kept)
```

Demo logins all use `SEED_PASSWORD` from `.env`:
- `admin@24buy7.test`
- `director@24buy7.test`
- `staff@24buy7.test`
- `manager@grabbit.test`
- `staff@grabbit.test`
- `ravi.refiller@example.com`
- `ravi.refiller+1@example.com`
- `admin@<org>.test` for the extra organizations

## 8. What comes next (Phase 3: tickets)

- Tickets with 4 statuses, one owner, transfers (accept or reject), comments, append-only history.
- Ticket numbers from a locked counter row.
- Resolved tickets and their history are deleted 6 months after resolution.
- Lists show recent tickets by default, with pagination and indexes from day one.
