# Phase 3 plan: core tickets

Status: **waiting for approval.** Items marked PROPOSED are my defaults where the question was left open; change any of them before we start.

## 1. Decisions (confirmed 2026-12-10)

| # | Topic | Decision |
|---|---|---|
| A1 | Naming | The 24buy7 (parent org) ADMIN is called **Super Admin** everywhere: UI, errors, code names, tests, docs. No database change: still role `ADMIN` in the org with `is_parent = true`. "Master scope" (Super Admin + Director) stays as an internal term. |
| 1 | Ticket number | One global counter: `SD-000001`, `SD-000002`, ... Generated inside the creating transaction from a locked counter row. |
| 2 | Fields | Title, description, optional machine code, optional customer name and phone. No priority, no category in v1. |
| 3 | Who creates | Everyone except the Director. A refiller may create a ticket only for a machine with an active assignment to them, or with no machine. |
| 4 | Attachments | Not in v1. |
| 5 | Status flow | OPEN → IN_PROGRESS (start work). IN_PROGRESS ↔ WAITING (reason: PART, CLIENT_OR_PARTNER, APPROVAL, OTHER_TEAM + optional note). Any open status → RESOLVED (one-line outcome). Reopen → IN_PROGRESS, owner = the resolver. |
| 6 | After accepting a transfer | Status goes back to OPEN for the new owner. |
| 8 | Passing on | After accepting, the receiver may transfer again; a note is then **required**. |
| 9 | Withdraw | The sender may withdraw a pending transfer (logged). |
| 10 | Escalation | A transfer flagged as escalation must go to a higher rank: Staff/Refiller (1) < Manager/Admin (2) < Super Admin (3) < Director (4). |
| 11 | Visibility | Setting `see_all_tickets_roles`, stored in the database, default `DIRECTOR, ADMIN, MANAGER`. Those roles see every ticket in their scope (master = all orgs, others = own org). Everyone else sees tickets they created, own, or were sent. Refillers also see tickets on machines assigned to them. Only the Super Admin can change the setting, from a screen. |
| 12 | Comments | Anyone who can see the ticket can comment. Director comments are highlighted. No internal/hidden comments. |
| 14 | Deactivating an owner | (Changed 2026-12-10.) Stays manual. The deactivated person's open tickets move to the admin who deactivated them (logged). The admin then sends each one on with a normal transfer; the receiver accepts or rejects, and a reject returns it to the admin. Transfers waiting for the deactivated person are rejected automatically and stay with the sender. |
| 15 | Retention | Daily job deletes tickets resolved more than 6 months ago, with their history. Unchanged. |
| 16 | Screens | My tickets, Incoming transfers (count badge in the top bar), All tickets (if allowed), Create, Ticket detail with actions and history. No notifications. |

## 2. PROPOSED (open points I filled in)

- **P1 Cross-org transfers (Q7).** A ticket belongs to one org. It can be transferred to an active user of **the same org or of 24buy7** (so Grabbit can hand work to 24buy7 support, and 24buy7 can hand it back). A 24buy7 person who is sent a Grabbit ticket can see that ticket (they are a participant), nothing else of Grabbit.
- **P2 Transfer targets.** Refillers cannot receive transfers in v1. The Director receives only escalations.
- **P3 Which org a new ticket belongs to.** The creator's org. The Super Admin creates in the org selected in the picker.
- **P4 Reopen override (Q13).** Super Admin anywhere; org Admin/Manager inside their own org. Logged as an override.
- **P5 While a transfer is pending.** The owner can still change status and comment, but cannot resolve or start a second transfer. The receiver can only accept or reject (reason required).
- **P6 Machine code** must exist in the ticket's org (checked through `DashboardDataProvider`).

## 3. Schema (one migration)

| Table | Key columns |
|---|---|
| `ticket_counters` | `name` (PK), `next_value`. One row `ticket`, locked with `SELECT ... FOR UPDATE`. |
| `tickets` | `id`, `number` (unique), `organization_id`, `title`, `description`, `machine_code` null, `customer_name` null, `customer_phone` null, `status` enum, `waiting_reason` null, `waiting_note` null, `outcome` null, `created_by_id`, `owner_id`, `resolved_by_id` null, `resolved_at` null, `created_at`, `updated_at`. Indexes for org/status/updated and owner/status. |
| `ticket_transfers` | `id`, `ticket_id`, `from_user_id`, `to_user_id`, `is_escalation`, `note`, `status` (PENDING, ACCEPTED, REJECTED, WITHDRAWN), `response_reason`, `created_at`, `responded_at`, generated `active_key` (= ticket id while PENDING) with a unique index: **at most one pending transfer per ticket**, enforced by MySQL (same trick as assignments). |
| `ticket_comments` | `id`, `ticket_id`, `author_id`, `body`, `created_at`. No update or delete. |
| `ticket_events` | `id` (auto increment), `ticket_id`, `actor_id`, `type`, `details` JSON, `created_at`. **Append-only history**: the code only inserts. |
| `ticket_participants` | `ticket_id`, `user_id` (PK pair). Who created, owned or was sent the ticket. Makes "my tickets" and visibility checks one simple query. |
| `app_settings` | `key` (PK), `value` JSON. Seeded with `see_all_tickets_roles`. |

Child tables use `ON DELETE CASCADE` so the retention job deletes a ticket and its history in one statement. Every ticket action runs in a transaction that first locks the ticket row, so two people clicking at the same moment cannot both win (for example accept and withdraw).

## 4. API (new)

| Endpoint | Purpose |
|---|---|
| `POST /tickets` | Create |
| `GET /tickets?view=mine\|incoming\|all&status=&search=&page=` | Lists (masters send `organizationId` for `all`) |
| `GET /tickets/incoming/count` | Top bar badge |
| `GET /tickets/:id` | Ticket, transfers, comments, history |
| `POST /tickets/:id/start`, `/wait`, `/resume`, `/resolve`, `/reopen` | Status actions (owner only, except reopen) |
| `GET /tickets/:id/transfer-candidates?search=` | Who it can be sent to |
| `POST /tickets/:id/transfers` | Transfer or escalate |
| `POST /tickets/:id/transfers/:tid/accept`, `/reject`, `/withdraw` | Answer a transfer |
| `POST /tickets/:id/comments` | Comment |
| `GET`, `PUT /settings/ticket-visibility` | Read the setting / Super Admin changes it |
| `GET /users/:id/open-work` | Counts shown before deactivating someone (open tickets they own, transfers waiting for them) |

## 5. Steps (each one verified before the next)

0. **Super Admin rename.** Names only; the 67 existing tests stay green.
1. **Schema:** entities and migration; check the tables in Beekeeper.
2. **Create, view, list:** ticket numbers, visibility rules, status actions. Tests, including cross-org reads that must fail.
3. **Transfers and escalation:** accept, reject, withdraw, pass-on note, rank check, one pending transfer. Tests, including a concurrency test.
4. **Comments, reopen + override, visibility setting.** Tests.
5. **Deactivation hand-over and retention job.** Tests.
6. **Seed:** a handful of demo tickets in different states.
7. **Frontend:** the five screens, top bar badge, Super Admin settings screen.
8. **Docs:** `api-phase3.md`, architecture and decision log updates.

FUTURE (not built): route tickets of other organizations' refillers to 24buy7 Customer Support instead of their own organization's management. Today 24buy7 refillers go to Customer Support and other refillers go to their own organization's management (see decision log, 2026-12-12).

Not in Phase 3: approvals and the Director overview (Phase 4, including the "Not picked up" alert), notifications, attachments, priority/category.
