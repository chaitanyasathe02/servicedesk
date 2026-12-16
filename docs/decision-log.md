# Decision log

## 2026-12-09 — Phase 2 foundation

Approved with the Phase 2 plan.

- **ORM: TypeORM.** Entities and migrations live in code. `synchronize` is off. Alternative was Prisma.
- **Passwords: bcrypt via `bcryptjs`, cost 12.** Same bcrypt algorithm, pure JavaScript, so Windows does not need a native compiler. Alternative was native `bcrypt` or argon2.
- **Tokens: JWT access (15 minutes) plus a refresh token (7 days).** The refresh token is an opaque random value. Only its hash is stored. The browser keeps it in an httpOnly cookie named `sd_refresh`. Each refresh rotates it. Logout revokes it. Alternative was one long-lived token.
- **UI: Vite, React, TypeScript, Tailwind.** No component library. Alternative was plain CSS or MUI.
- **Master scope:** `organizations.is_parent` and role `ADMIN` or `DIRECTOR`. The parent organization is 24buy7. The API cannot create a second parent.
- **Roles:** `DIRECTOR`, `ADMIN`, `MANAGER`, `STAFF`, `REFILLER`. Admin and manager share user-management capability. Scope comes from the organization.
- **Machines in development:** `machine_references` is a mock stand-in read through `DashboardDataProvider`. The existing 24buy7 dashboard remains the future source of truth. Sample orders live in the mock provider, not in a table.
- **Ticket visibility flag:** not stored yet. Tickets are a later phase. When they arrive, the flag should be data, not a code change.

Local MySQL is the Docker container in `docker-compose.yml` only.

## 2026-12-10 — Phase 2 permission clarifications

- **Director** can view all users. Updated later the same day: the Director's only user-management power is **24buy7 Admin access**. Only the Director can create a 24buy7 Admin, promote someone to 24buy7 Admin, or edit, deactivate or demote one. The 24buy7 Admin keeps every other power but cannot create or manage 24buy7 Admins.
- **Directors are never created in the app.** Only the developer's setup or seed script creates them, and nobody can edit a Director through the API except their own name and password.
- **Self-service:** every user may change their own name and password, never their own role or status. Changing your own password requires the current password. Any password change signs that user out everywhere; the My account screen signs you straight back in with the new password.
- **Client-org Admin or Manager** can create Admin, Manager, Staff and Refiller logins in their own organization (same level allowed, never broader).
- **New organizations** are created only by the 24buy7 (master) Admin. The API cannot create a parent organization.
- **Staff** can view the users of their own organization, read-only. Refillers see only themselves.
- **One active assignment per refiller and machine, enforced by MySQL:** a stored generated column `active_key` (`user_id:machine_code` while active, NULL once ended) with a unique index. A parallel duplicate gets 409. Alternative was a MySQL functional index, which TypeORM's migration generator does not understand.
- **Many organizations, one at a time:** master users (24buy7 Admin and Director) pick one organization in a searchable top-bar picker (entry = org name + main admin). There is no "all organizations" view; master list requests must name an organization. All lists are paginated.
- **Main admin of an organization:** its earliest-created active ADMIN, otherwise its earliest active MANAGER.
- **Refresh token cleanup:** tokens expired or revoked more than 30 days ago are deleted at startup and daily.
- **Ticket history retention (Phase 3): 6 months.** A resolved ticket and its history are deleted automatically 6 months after resolution. Open tickets are never deleted. History stays append-only until then. AGENTS.md section 5 is updated. Alternative was keeping everything, with archiving after 2 years.
- **Refiller assignments:** outside master admin, the refiller and the machine must both belong to the actor's own organization.

## 2026-12-10 — Phase 3 decisions

Answers to the Phase 3 questions. Full detail in `docs/phase3-plan.md`.

- **Super Admin:** the 24buy7 (parent org) ADMIN is called Super Admin everywhere. Names only, no schema change. Alternative was a new `SUPER_ADMIN` role in the database.
- **Ticket numbers:** one global counter, `SD-000001`. Alternative was a prefix per org.
- **Fields:** title, description, optional machine code, optional customer name and phone. No priority, category or attachments in v1.
- **Status flow:** OPEN → IN_PROGRESS ↔ WAITING (reason + optional note) → RESOLVED (outcome). Reopen → IN_PROGRESS with the resolver as owner. Accepting a transfer resets the status to OPEN.
- **Transfers:** a note is required when passing on a received ticket. The sender can withdraw a pending transfer. Escalation must go to a higher rank (Staff/Refiller < Manager/Admin < Super Admin < Director).
- **Visibility setting** `see_all_tickets_roles` lives in the database (default Director, Admin, Manager) and only the Super Admin can change it. Others see tickets they created, own or were sent; refillers also see tickets on their assigned machines.
- **Comments:** visible to everyone who can see the ticket; Director comments highlighted; no internal comments.
- **Deactivating an owner:** the admin must choose who takes over their open tickets (logged).
- PROPOSED (in the plan, not yet confirmed): transfers go to the same org or to 24buy7; refillers do not receive transfers; reopen override by Super Admin or same-org Admin/Manager.
- **Deactivating a ticket owner (changed the same day):** kept manual. Their open tickets move to the admin who deactivated them (logged as REASSIGNED). The admin sends each one on with a normal transfer, which the receiver accepts or rejects (a reject returns it to the admin). Transfers waiting for the deactivated person are rejected automatically and stay with the sender. A pending transfer can be withdrawn by the ticket's current owner. Alternative was the admin choosing a new owner directly.
- **Retention is automatic:** a daily job deletes tickets resolved more than 6 months ago. There is no manual delete.
- **"Not picked up" alert (Phase 4):** the Director gets an in-app badge and list of transfers waiting more than **4 working hours** for accept or reject, and follows up manually. The threshold is a setting the Super Admin can change. To define in Phase 4: what counts as working hours. No email or WhatsApp in v1.

## 2026-12-12 — Refiller assignments and refiller tickets

- **Assignments are not managed in ServiceDesk.** The main 24buy7 dashboard owns refiller-to-machine assignments. ServiceDesk only reads them through `DashboardDataProvider` (`listMachineCodesForRefiller`). The assignment endpoints and screens were removed. The `refiller_machine_assignments` table stays only as mock sample data filled by the seed. ServiceDesk will be integrated into the main dashboard later.
- **Refillers raise tickets but never receive them.** Like customers: they cannot be transfer targets (backend refuses it), and their menu has only My tickets, New ticket, Machines and My account.

## 2026-12-12 — Customer Support routing

- **Customer Support is a flag, not a role.** `users.is_customer_support` (default false) is an extra duty on top of the role. Only the Super Admin can set or clear it (create and update user). The backend refuses it for people outside 24buy7 and for REFILLER and DIRECTOR targets. Alternative was a new `CUSTOMER_SUPPORT` role.
- **Automatic routing.** When a 24buy7 refiller creates a ticket, the same transaction creates a PENDING transfer addressed to the Customer Support team (`ticket_transfers.to_team`, `to_user_id` null). Refillers of other organizations are not routed yet (future item in `docs/phase3-plan.md`).
- **First accept wins.** Every active Customer Support user sees the team transfer in Incoming and can open the ticket. The first to accept becomes owner; the transfer row is locked so a simultaneous second accept gets 409. The accepting person is stored in `to_user_id`.
- **No send-back.** A team transfer cannot be rejected or withdrawn (403). Customer Support closes duplicates and non-issues by accepting and resolving with an outcome.
- **The refiller may only comment** while the ticket waits for pickup (backend refuses start, hold, resolve, transfer).
- With no Customer Support users the ticket simply waits; the Director and see-all users still see it.

## 2026-12-12 — Ticket types and POS IDs

- **Every ticket has a type:** `MACHINE` or `GENERAL` (`tickets.type`, required on create). `MACHINE` is for a problem with one specific machine and **requires a machine code** (400 otherwise). `GENERAL` is for onboarding, payments, accounts and anything else; the machine code stays optional. There is no fixed category or problem list. Anyone, refillers included, may raise either type. Existing tickets were migrated: with a machine code becomes MACHINE, otherwise GENERAL.
- **POS IDs are optional and several per ticket** (max 10, letters, digits, hyphens and underscores, 1 to 64 characters, duplicates removed case-insensitively). Stored in the child table `ticket_pos_ids` (not JSON) so they can be searched; the ticket list search also matches machine code and POS ID by prefix, and the list has a `type` filter.
- **Not validated against the dashboard yet.** The mock provider has no POS data, so POS IDs are free text for now. Checking them against the real dashboard is a Phase 5 integration item.

## 2026-12-12 — Refillers only raise and comment; organization management team

- **A refiller may never start, wait, resolve, transfer, escalate or reopen a ticket**, in any organization and in any state, even as the owner on paper. They may create tickets and comment. Enforced in `allowedActions` (`['comment']`) and in every service action (403 `Refillers can only raise tickets and comment`).
- **Tickets of non-24buy7 refillers go to their own organization's management** (new team `ORG_MANAGEMENT`, same team-transfer mechanism as Customer Support). Eligible receivers are the active ADMIN and MANAGER users of the ticket's own organization only (never other organizations, never master users just because of their scope). They see the ticket in Incoming while it is pending; first to accept wins (409 for the loser); no reject and no withdraw. Label: "<Organization> management (team)". Alternative (later, user's call): route them to 24buy7 Customer Support instead.
- **Existing data:** migration `RouteExistingRefillerTickets` gives every unresolved refiller-owned ticket without a pending transfer an automatic PENDING team transfer (Customer Support for 24buy7 refillers, organization management for others). The enum change is its own migration (`OrgManagementTeam`) with a real `down`; the data fix has no `down` because history is append-only.

## 2026-12-12 — Mapping a ServiceDesk login to a dashboard refiller

- **By the main dashboard's refiller ID, not by email.** When the real `DashboardDataProvider` is built (Phase 5), each refiller login stores the dashboard refiller ID it belongs to, and machine assignments are looked up by that ID. A refiller with logins in several organizations (plus-addressed emails) maps each login to its own refiller record.
- PROPOSED for Phase 5: a nullable `dashboard_refiller_id` column on `users`, set when the admin creates the refiller login. The mock provider keeps using the local sample table until then.

## 2026-12-12 — The Super Admin can pick up any team's ticket

- Customer Support stays the first point of contact for customer and refiller tickets. In addition, the **Super Admin** (24buy7 ADMIN) sees every pending team ticket (Customer Support and every organization's management queue) in Incoming and may accept it, becoming owner, and then transfer it like any owned ticket. First accept still wins (409 for the loser); no reject or withdraw. The Director is not included.

## 2026-12-14 — The Director edits users; email and organization can change

Requested after the Director review; decided with the user.
- **The Director edits any user** in any organization (name, role, active, password, email, organization), including making or unmaking Super Admins. He still **creates** only Super Admins; other logins are created by the Super Admin and client admins. Director accounts are still not editable in the app. Replaces "the Director is otherwise view-only".
- **Email change: Director and Super Admin only, always with a new password** (400 without one). The new email must be unused (409). The user is signed out at once and only the new email with the new password works.
- **Immediate sign-out:** new column `users.credentials_changed_at`. When someone else changes a user's email, organization or password, it is set to now and the refresh tokens are revoked. Access tokens carry their issue time in milliseconds (`issuedAtMs`), and `JwtStrategy` refuses any token issued before `credentials_changed_at`, so the user does not keep working for the rest of the 15-minute token.
- **Organization move: Director and Super Admin only.** Refused (409, listing the ticket numbers) while the user owns an open ticket or has a transfer waiting for them; checked inside the transaction with the user row locked. Leaving 24buy7 clears the Customer Support duty and the approver title. Role rules apply in the new organization: becoming an ADMIN of 24buy7 is becoming a Super Admin, which only the Director can do. Refresh tokens are revoked.
- Nobody changes their own email or organization. Client admins and managers cannot change either.
- Email and organization changes are written to the server log (user ID, actor ID, old and new organization ID). A user audit table is not built.

## 2026-12-14 — New organizations are created with their first admin

- The Super Admin creates a client organization on the new **Organizations** page together with its first admin (name, email, password, role ADMIN). Both are saved in one transaction or neither is, so a new organization is never left without an admin. `POST /organizations` now requires `firstAdmin`.
- Organization names must be unique, compared case-insensitively. Checked in the service (409); there is no unique index because the test database already holds repeated names from earlier runs. PROPOSED: add a unique index once that data is cleaned.
- The Director still cannot create organizations (unchanged).

## 2026-12-14 — Client companies see all of their own tickets

- In a client organization (not 24buy7), every ADMIN, MANAGER and STAFF user sees all of that organization's tickets: in All tickets and by opening them. One rule in `canSeeAllTickets` (`tickets/ticket-access.ts`), so lists, details and actions agree.
- Seeing is not acting: only the owner works on a ticket, and only the organization's admins and managers can pick up its refiller team tickets (a staff member gets 403, not 404, now that they can see it).
- Unchanged: refillers see only tickets on their assigned machines. 24buy7 users follow the visibility setting, which now applies to 24buy7 only. Nobody sees another client company's tickets.

## 2026-12-16 — Escalation follows a reporting chain

- An escalation is a transfer that can go only to **the person you report to**. The old "anyone more senior by role" rule (`rankOf`) is removed. Same accept or reject step as any transfer.
- Each user has an optional `reports_to_id` (new column, FK to users, cleared if the manager is deleted). **Only the Super Admin** sets it (users list and edit screen, or when creating a user). The Director and client admins get 403.
- Rules (backend, 400 unless noted): the manager must exist (404), be active, not a refiller, not the user themself; refillers and the Director cannot have one; a client-company user reports only inside the same company (the client chain ends at the client's top admin; escalation across to 24buy7 is to be discussed later); a 24buy7 user reports only to a 24buy7 user (the Director included); no loops.
- Moving a user to another organization, or making them a refiller, clears their own link and every link pointing at them.
- No manager means no escalation (400 "You have no one to escalate to..."). Any other target is 400 "An escalation can only go to the person you report to". Only people who report directly to the Director can escalate to him; someone who accepts an escalation can escalate further to their own manager.
- API: users carry `reportsTo: { id, fullName } | null`; send `reportsToId` (UUID or null) on create and update. The ticket detail carries `escalateTo: { id, fullName } | null`, set only when the viewer may escalate that ticket now. The candidate list for an escalation returns just the manager.
- **Hierarchy page (Super Admin only)** is the one central place to manage the chain: an indented tree for the selected organization, a "Not in the chain" list, an inline "Reporting person" select per row (saves at once), and a flag when someone's reporting person is inactive. Backend: `GET /users/hierarchy?organizationId=` and `PUT /users/:id/reports-to` (any non-Director, non-refiller user, Super Admins included; Director and everyone else get 403). Hierarchy changes lock the organization row (`SELECT ... FOR UPDATE`, released at commit) and read the walked chain with locks, so two simultaneous edits cannot create a loop; `PATCH /users/:id` uses the same path.
- The UI calls it **"Reporting person"** (data names stay `reports_to_id` / `reportsTo`). `/auth/me` and login now return the real `reportsTo`.
- **Planned, not built:** approvals will follow the same chain. The owner asks their reporting person, who approves, rejects, or forwards to their own reporting person, ending at the Director.
- Ticket page: Resolve, Transfer and Escalate are separate buttons. Escalate opens a panel "Escalate to <name>" with a required note (enforced in the UI); a Request approval button will join them later.

## 2026-12-16: Director overview

- `GET /overview` (optional `?organizationId=`) is read-only and open only to the Director and the Super Admin (403 for everyone else). It covers all organizations. It returns open tickets by status (Waiting split by reason) and by organization, pending escalations, "Not picked up", the 10 oldest open tickets, and `approvalsWaiting` (always an empty list until approvals are wired in; the page says "Approvals arrive in the next update").
- **Working hours** (decided): Monday to Saturday, 10:00 to 19:00 India time (UTC+5:30, no daylight saving). Sundays do not count, holidays are ignored, timestamps stay UTC in the database. Pure function `workingMillisBetween` in `backend/src/overview/working-hours.ts`, with unit tests.
- **Not picked up** = any PENDING transfer (to a person or a team, escalations included) that has waited more than the threshold in working hours, longest first. Pending escalations lists every pending transfer with `is_escalation`, with the same wait time.
- **Threshold**: app setting `not_picked_up_threshold_hours`, default 4, whole number 1 to 72. `GET/PUT /settings/not-picked-up-threshold`; the Super Admin changes it (Settings page), the Director may read it. No migration: it uses the existing `app_settings` table.
- The overview page filters by organization with a plain "All organizations" select, not the header `OrganizationPicker`, which always has one organization chosen and changes the whole app.
- **Several reporting persons (decided 2026-12-16, later the same day).** One person can have up to 10 reporting persons (for example a technician reports to both the Ops Head and the Finance Head). Stored in the join table `user_reporting_persons` (replaces `users.reports_to_id`; existing links were copied by the migration). When escalating (and later when requesting approval) the owner **picks any one** of them; it is the same list for both. Each person is validated as before (active, not a refiller, not themself, same company, the Director has none); duplicates are removed; no loops over any upward path; only the Super Admin edits the list (`PUT /users/:id/reporting-persons` with `{ reportingPersonIds }`, or the same field on create and PATCH). Same organization-row locking. Users carry `reportingPersons: [{id, fullName}]`; the ticket detail carries `escalationTargets` (valid targets only). The Hierarchy page shows each person once, with chips and "also reports to" notes.

## 2026-12-16 — Approvals follow the reporting persons

- Replaces the old "named approver" model: titles (Operations Head, Finance Head) are labels only, and `GET /approvers` is removed. The owner asks **one of their own active reporting persons** (the same list as escalation targets).
- Scope: 24buy7 tickets only for now (400 otherwise). Only the owner asks; refillers get 403; not on a resolved ticket or while a transfer is pending.
- A request has a required description (1 to 1000 characters) and an optional amount in rupees (DECIMAL(12,2), greater than 0, two decimals; not editable). **Several requests can be open on one ticket at the same time**, even to the same person (cap 20; 400 above it). Only the first open one moves the ticket to WAITING with reason APPROVAL; answers never change the status.
- The current approver approves or rejects (reason required, final), or **sends up** to one of their own reporting persons (note required); the Director, with none, cannot. The owner can cancel an open request (reason) or record a verbal approval (already APPROVED, `is_verbal`, status unchanged).
- Transfer and Escalate are refused (409 "Cancel the open approval request first") while any request is open; resolving cancels all open requests ("Ticket resolved").
- Each request locks its own row after the ticket row, so two answers to one request cannot both win; separate requests are independent.
- Visibility: anyone who is or was the current approver becomes a ticket participant, so they can open and comment on the ticket. Other organizations still get 404.
- Data: `approval_requests` and an append-only `approval_steps`; every event is also written to the ticket history (`APPROVAL_*`). API: `POST /tickets/:id/approvals`, `/approvals/verbal`, `/approvals/:requestId/approve|reject|forward|cancel`, `GET /approvals?view=waiting|sent|decided`, `GET /approvals/count`. The ticket detail carries `approvals` (with steps and per-viewer permissions) and `approvalTargets`; `allowedActions` gains `requestApproval` and `recordVerbal`. The overview's `approvalsWaiting` lists the signed-in person's open requests.
- UI: an Approvals section on the ticket (compact rows, open first, expandable timeline and buttons), an Approvals page with a count badge, and a Resolve notice "Waiting for <name> to accept the escalation" while a transfer is pending.
