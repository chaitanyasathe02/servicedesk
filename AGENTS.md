# AGENTS.md: 24BUY7 ServiceDesk

This file is the project's standing instructions. Read it fully before planning or writing any code, and re-read it at the start of each new task.

## 1. What this project is

ServiceDesk is an internal ticketing and accountability system for 24buy7, a vending machine company in Mumbai. It will be used by 24buy7 staff, by other vending companies that 24buy7 serves (for example Grabbit), and by refilling partners ("refillers").

It is not a record of every call. Customer Support takes about one call every two minutes, and most are resolved on the call or on WhatsApp. A ticket is created only when work leaves the hands of the person who received it.

Goals: few steps, simple and quick to use, clear accountability (one owner at a time), and full visibility for the Director.

It will eventually be integrated into the existing 24buy7 dashboard.

## 2. How to work with me

I am the developer and I am learning while building. Follow these rules:

1. **Plan first.** For any task bigger than a small fix, produce a plan and wait for my approval before writing code.
2. **One phase at a time, small steps.** Never generate the whole application at once. Finish and verify one step before the next.
3. **Explain decisions briefly.** When you choose a library, a table design or a pattern, say what it is, why you chose it, and what the alternative was.
4. **Ask before big assumptions.** If a requirement is unclear, ask me. Do not invent business requirements. Mark anything that is proposed and not confirmed as "PROPOSED".
5. **Show how to run and test** every step: exact commands, expected output, and a quick way to check it works.
6. **Keep changes focused.** Do not edit files unrelated to the task. Do not refactor working code unless I ask.
7. **Never commit secrets** and never touch the production database (see section 9).
8. **When you are done with a step, summarise:** what you changed, which files, how to verify it, and what is not done yet.

## 2a. Definition of done for any step

A step is done only when: the code runs, the relevant tests pass, the verification steps I can follow work, and permission rules were checked from the backend (not only the UI).

## 3. Confirmed technical stack

| Layer | Choice |
|---|---|
| Frontend | React, TypeScript |
| Backend | Node.js, NestJS, TypeScript |
| Database | MySQL 8 (the existing company database is MySQL) |
| Language | TypeScript throughout |
| Local environment | Docker (MySQL runs in a container) |
| Editor and tools | Cursor, Beekeeper Studio (database viewer), Postman or similar for API tests |
| Hosting later | AWS, configuration via environment variables |

Not yet decided, to be proposed in the Phase 2 plan and approved by me: the ORM (compare Prisma and TypeORM with MySQL), the password hashing library, the token approach (JWT access and refresh), the UI component and styling library.

## 4. Repository layout

```
servicedesk/
  AGENTS.md
  docker-compose.yml
  .env.example          (committed, no real secrets)
  .env                  (never committed)
  backend/              NestJS app
  frontend/             React + TypeScript app
  docs/                 design document, decision log
```

Backend structure inside `backend/src`: one NestJS module per feature (auth, users, organizations, machines, tickets later), with controllers (HTTP only), services (business rules), and data access separated. Shared guards and decorators live in a `common` folder.

## 5. Product rules (confirmed)

### Ticket statuses
Four statuses only: **OPEN, IN_PROGRESS, WAITING, RESOLVED.**
- WAITING always has one required reason: part, client or partner, approval, or another team.
- RESOLVED requires a one-line outcome.
- "Transfer pending" is a label on a ticket, not a status.

### Ownership and transfers
1. Every ticket has exactly one owner at all times. The creator owns it until a transfer is accepted.
2. Only the owner can start work, put it on hold, request approval, transfer, or resolve. A **refiller never can**, in any organization or state: refillers only create tickets and comment. Their tickets go automatically to a team (Customer Support for 24buy7 refillers, the organization's own admins and managers for other organizations); the first team member to accept becomes owner.
3. A transfer is a proposal. The receiver accepts (and becomes owner) or rejects with a reason (it returns to the sender). While pending, the sender stays owner and cannot resolve.
4. A received ticket cannot be passed on directly. The receiver must accept and investigate first (then transfer with a note), or reject it.
5. Only the person who resolved a ticket can reopen it, with a reason. An admin can override and reopen; every override is logged.
6. Escalation is a transfer to one of the people you report to (your reporting persons, up to 10, set by the Super Admin; the Director and client admins cannot set them). The owner chooses one each time. A client company's chain stays inside that company. It uses the same accept or reject step.
7. Every action is recorded with who and when. History is append-only and cannot be edited.
8. Retention: a resolved ticket and its history are deleted 6 months after it was resolved. Open tickets (and tickets reopened within the 6 months) are never deleted. Deletion is automatic, never manual. (Decided 2026-12-10, implemented in Phase 3.)
9. Customer Support routing: a ticket created by a 24buy7 refiller is automatically proposed to the Customer Support team (users flagged `is_customer_support`, set only by a Super Admin). The first to accept becomes owner; it cannot be rejected or sent back. Until then the refiller can only comment. (Decided 2026-12-12.)

### Approvals
Optional on any ticket, never required, and for 24buy7 tickets only for now. The owner asks one of their own reporting persons (the same list used for escalation), with a required description and an optional amount in rupees. A ticket can have several open requests at once (at most 20), even to the same person; each is answered independently. The current approver answers Approve or Reject, always with a reason (final), or sends the request up to one of their own reporting persons with a note; a person with no reporting person (the Director) cannot send up. The owner keeps the ticket, can cancel an open request with a reason, and can record a verbal approval. While any request is open, Transfer and Escalate are refused; resolving the ticket cancels all open requests. Answers never change the ticket status; the first open request puts the ticket on hold (waiting for approval). Titles such as Operations Head are labels only.

### Director
Sees all tickets in scope (read-only plus comments, comments highlighted). Approves or rejects approval requests with a reason. Accepts or rejects escalations. Can transfer a ticket he owns; the receiver sees a "Transferred by Director" highlight and can still reject with a reason.

### Tickets and machines
- A machine is identified by its **machine code** (for example 30089). Every ticket has a **type**: `MACHINE` (a problem with one machine, machine code required) or `GENERAL` (onboarding, payments, accounts, anything else; machine optional). A ticket may also carry optional **POS IDs** (up to 10, searchable; not yet validated against the dashboard, a Phase 5 item).
- Refunds are handled in the existing operations dashboard. ServiceDesk does not process refunds.

### Visibility flag
A single configurable setting controls who can see all tickets. Currently only Director and Admin. It must be changeable without code changes. In client companies (not 24buy7), every admin, manager and staff member always sees all of their own company's tickets; the setting applies to 24buy7 only. Refillers still see only tickets for their assigned machines. (Decided 2026-12-14.)

## 6. Organizations, roles and access (confirmed)

24buy7 sells machines and services to other vending companies. Every user, machine and ticket belongs to one **organization**.

| Level | Who | Scope |
|---|---|---|
| Master | Super Admin (24buy7 Admin), 24buy7 Director | All organizations |
| Organization admin / manager | Senior people at a client company | Their own organization only |
| Staff | Employees at 24buy7 or a client company | Their own organization; at 24buy7 subject to the visibility flag, at a client company all of its tickets |
| Refiller | Refilling partner | Only machines assigned to them |

- "Admin" and "manager" are the same capability. Only the scope differs.
- Admins and managers can create logins for everybody (including refillers), and manage users, always within their own scope. Refiller-to-machine assignments are not managed in ServiceDesk.
- **Guardrails, enforced on the backend:** (1) an admin or manager can create logins only inside their own scope; (2) they cannot grant a broader scope than their own.
- The Director can edit any user (including email and organization) but creates only Super Admins. Only the Director and the Super Admin can change a user's email (always with a new password; the user is signed out at once) or move them to another organization; a move is blocked while the user has open tickets or waiting transfers. (Decided 2026-12-14.)
- A refiller sees a machine only if the main dashboard has an active assignment between that refiller's login and that machine. ServiceDesk only reads assignments from the main dashboard through `DashboardDataProvider` and never creates or ends them (decided 2026-12-12). The same assignment decides which tickets, sales per machine, order details and summaries they see.
- Refillers are like customers: they raise tickets but never receive them (no transfers to refillers).
- PROPOSED data model (confirm in the Phase 2 plan): an `is_parent` flag on the organization. Users of the parent organization (24buy7) with the ADMIN or DIRECTOR role have master scope; everyone else is limited to their own organization.

## 7. Login rules (confirmed)

- The login form has two fields: **email and password**. Email is the unique identifier.
- A refiller who works for several organizations has one login per organization, using plus-addressed emails (for example `name@gmail.com` and `name+1@gmail.com`). These are separate accounts. Password reset codes go to the same inbox. This was tested on the existing dashboard.
- The organization comes from the account, so the login form has no company picker.
- The security boundary is the server-side scope check, not the email address.
- Store email as the login identifier. Do not normalise away the `+` part.

## 8. Data and integration

- The existing 24buy7 dashboard backend is the source of truth for machines, products, devices (POS IDs) and orders.
- ServiceDesk reads that data through a **single data-layer interface** (for example `DashboardDataProvider`, with methods like "get machine by code" and "list orders for a machine").
- During development, implement a **mock provider** returning sample machines and orders. When the real connection is ready, only the provider implementation changes.
- Do not store payment keys, merchant keys or SIM credentials anywhere in ServiceDesk.

## 9. Security rules (non-negotiable)

- Enforce all permissions on the backend. Hiding buttons is not security.
- Hash passwords. Never store or log plaintext passwords.
- Validate all input (DTOs with validation pipes).
- No hardcoded secrets. Use environment variables. `.env` is in `.gitignore`; commit only `.env.example`.
- Use transactions for operations that must succeed or fail together (for example transfers, ticket creation with its history).
- Ticket numbers must be unique under concurrent creation. Generate them inside a transaction using a locked counter row. The exact format is not decided.
- Use `utf8mb4` and store timestamps in UTC.
- Never return sensitive internal fields (password hashes, secrets) in API responses.
- **Never connect this project to the production database.** Local development uses the Docker MySQL container only.
- Schema changes are made through migrations in code, never by hand in a database viewer.

## 10. Coding conventions

- TypeScript strict mode on. Avoid `any`.
- Controllers stay thin. Business rules live in services. Permission checks live in guards and services, not in controllers or the frontend.
- Meaningful names, small functions, no dead code.
- Add tests for permission and scope rules, especially cross-organization access, which must fail.
- Keep dependencies minimal. Ask before adding a new one and explain why.
- API responses use consistent error shapes and correct HTTP status codes.

## 11. Phases

1. Planning and architecture (done: see `docs/`).
2. **Setup, login, organizations, roles and scope (current).**
3. Core tickets: create, transfer, accept or reject, resolve, comments, history.
4. Approvals and the Director overview.
5. Machines, clients, refiller assignments, dashboard data layer integration.
6. Internal pilot and rollout.

Do not start a later phase until I say the current one is working.

## 12. Current phase: Phase 2 scope

Build only the following:

1. Monorepo scaffold (`backend/`, `frontend/`, `docs/`), Git ready, with `.gitignore` covering `.env`.
2. `docker-compose.yml` running MySQL 8 with a named volume, a healthcheck, and credentials and port taken from `.env`. Provide `.env.example`.
3. NestJS backend: configuration module, database connection, migrations set up.
4. PROPOSED schema (show it to me for approval before implementing): `organizations`, `users` (login email unique, password hash, organization, role, active flag), role and scope handling, `refiller_machine_assignments` (with assigned and ended timestamps), and mock machine references.
5. Authentication: login with email and password, token issuing, a "current user" endpoint, logout handling, rate limiting on login.
6. Authorization: guards for role and scope. Master, organization admin or manager, staff and refiller rules as in section 6.
7. User management endpoints with the two guardrails from section 6, including creating refiller logins. Assignments are read-only data from the provider (see section 6).
8. Mock `DashboardDataProvider` with sample machines and orders.
9. Seed script: parent organization 24buy7, a demo client organization, an admin, a director, a staff user, and one refiller with two plus-addressed logins in two organizations, plus mock machines assigned to them (sample rows in the mock provider's table).
10. Frontend: login page (email and password), protected routes, a simple layout showing the signed-in user and organization, and a basic users list and create screen. Keep the design clean and simple.
11. Tests: login works and fails correctly; a user from one organization cannot read or create anything in another; an admin cannot create a login with broader scope than their own; a refiller sees only assigned machines.

Not in Phase 2: tickets, comments, approvals, notifications, SLAs, dashboards, reports, email, WhatsApp, a client portal.

## 13. Out of scope for version one

Client portal beyond refillers, email-to-ticket, WhatsApp integration, automatic ticket creation from machine alerts, advanced reports, detailed service-level timers.
