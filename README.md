# ServiceDesk

An internal ticketing and accountability system for **24buy7**, a vending machine company in Mumbai. It is built for 24buy7 staff, for the client vending companies 24buy7 serves, and for the refilling partners who stock the machines.

Customer Support handles roughly one call every two minutes, and most calls are resolved on the spot. The problems came from the rest: when work had to move to someone else, it was handed off over WhatsApp, nobody clearly owned it, and the Director could not see what was stuck. ServiceDesk creates a ticket **only when work leaves the person who received it**. From then on the ticket always has exactly one owner, every handover must be accepted, and every action is recorded.

![Director overview](docs/screenshots/overview.png)

## Features

- **One owner at a time.** A transfer is a proposal: the receiver accepts it, taking ownership, or rejects it with a reason. Only the owner can start work, put the ticket on hold, resolve it or transfer it.
- **Four statuses:** Open, In progress, Waiting (always with a reason: part, client, approval or another team) and Resolved (always with an outcome).
- **Reporting hierarchy.** The Super Admin manages it on an org-chart page. It drives both escalation and approvals.
- **Approvals.** The owner asks one of their reporting persons, with an optional amount in ₹. That person approves, rejects or sends the request up the chain. A verbal approval can be recorded, and several requests can be open at once.
- **Automatic routing.** Refiller tickets go to a team queue, Customer Support or the client company's managers, and the first person to accept becomes the owner.
- **Multi-organization access.** Roles are Director, Super Admin, Admin/Manager, Staff and Refiller. The server checks scope on every request, so no user can read another company's data.
- **Director overview.** Open work by status and organization, pending escalations, and tickets "not picked up" after N working hours (Mon–Sat, 10:00–19:00 IST).
- **Append-only history** on every ticket. Resolved tickets are deleted automatically 6 months after resolution.

| All tickets | Ticket with a pending escalation | Reporting hierarchy |
|---|---|---|
| ![Tickets](docs/screenshots/tickets.png) | ![Ticket](docs/screenshots/ticket.png) | ![Hierarchy](docs/screenshots/hierarchy.png) |

## Stack

| Layer | Choice |
|---|---|
| Backend | NestJS, TypeScript, TypeORM (migrations in code) |
| Database | MySQL 8 in Docker (utf8mb4, UTC) |
| Frontend | React, TypeScript, Vite, Tailwind |
| Auth | JWT access token (15 min) with a rotating refresh token in an httpOnly cookie; bcrypt password hashes; login rate limiting |
| Tests | Jest and Supertest end-to-end tests against a real MySQL test database |

Machines, orders and refiller assignments belong to the company's existing dashboard. ServiceDesk reads them only through a `DashboardDataProvider` interface. A mock implementation stands in for it during development, so connecting the real dashboard later means replacing one class.

## Design highlights

- **Permissions live on the backend.** Hiding a button is not security. Scope rules are in one place (`backend/src/common/scope.ts`), and tests cover the cases that must fail: cross-organization access, an admin granting broader scope than their own, and refillers acting on tickets.
- **Concurrency is handled in the database.** Ticket numbers come from a locked counter row inside a transaction. When several people race to accept the same team ticket, the first accept wins and the others get 409. Hierarchy edits lock the organization row, so two admins cannot create a loop at the same time.
- **Every decision is written down.** [`docs/decision-log.md`](docs/decision-log.md) records each choice, the alternative that was rejected, and the reason.

## Run it locally

Prerequisites: Node.js 22+ and Docker Desktop.

```bash
cp .env.example .env              # then fill in the passwords and secrets
npm install --prefix backend
npm install --prefix frontend

npm run db:up                     # MySQL in Docker
npm run migration:run
npm run seed                      # demo organizations, users, machines and tickets

npm run dev:api                   # API on http://localhost:3000/api
npm run dev:web                   # app on http://localhost:5173
```

Sign in with a seeded login such as `director@24buy7.test`, `admin@24buy7.test` or `staff@24buy7.test`. The password is the `SEED_PASSWORD` value from your `.env`.

Run the tests (they rebuild the `servicedesk_test` database):

```bash
npm run test:e2e
```

## Documentation

- [`docs/architecture.md`](docs/architecture.md): how the parts fit together
- [`docs/decision-log.md`](docs/decision-log.md): every decision and why
- [`docs/api-phase2.md`](docs/api-phase2.md), [`docs/api-phase3.md`](docs/api-phase3.md): API endpoints and who may call them
- [`AGENTS.md`](AGENTS.md): the project rules, also used as instructions for AI coding agents

## Status

Phases 1–3 (setup, auth, organizations, core tickets) are complete. Phase 4 (approvals, Director overview) is built and in user testing. Next is Phase 5, integration with the main 24buy7 dashboard.
