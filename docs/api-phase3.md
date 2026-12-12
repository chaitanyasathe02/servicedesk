# Phase 3 API contract (steps 1-4: create, view, list, status actions, transfers, comments, reopen, visibility setting)

All routes are under `/api` and need `Authorization: Bearer <accessToken>`. Errors use `{ statusCode, message, error }`.
The settings screen (frontend) comes in a later step.

## Who can see a ticket

A ticket is visible to the actor if ANY of these is true:

1. **See-all.** The Director always sees every ticket in every organization. Other roles listed in the setting `see_all_tickets_roles` (stored in `app_settings`, default `DIRECTOR, ADMIN, MANAGER`) see every ticket: Super Admin in all organizations, anyone else in their own organization. A REFILLER never gets see-all, even if listed. Unknown values in the setting are ignored.
2. **Participant.** The actor created, owned or was sent the ticket (row in `ticket_participants`). Works across organizations.
3. **Customer Support queue.** The actor has `isCustomerSupport` and a Customer Support team transfer is PENDING on the ticket. After someone accepts, the normal participant rules apply (the accepter becomes a participant).
4. **Refiller on a machine.** The ticket is in the refiller's organization and its machine code has an active assignment (not ended) to that refiller.

A ticket the actor cannot see returns **404**, never 403.

## Endpoints

| Method and path | Who | Result |
|---|---|---|
| `POST /tickets` | everyone except the Director | 201 ticket detail |
| `GET /tickets?view=&status=&type=&search=&organizationId=&page=&pageSize=` | any signed-in user | 200 `{ items, total, page, pageSize }` |
| `GET /tickets/:id` | anyone who can see it | 200 ticket detail |
| `POST /tickets/:id/start` | owner | 200 ticket detail, OPEN to IN_PROGRESS |
| `POST /tickets/:id/wait` `{ reason, note? }` | owner | 200, IN_PROGRESS to WAITING |
| `POST /tickets/:id/resume` | owner | 200, WAITING to IN_PROGRESS |
| `POST /tickets/:id/resolve` `{ outcome }` | owner | 200, OPEN, IN_PROGRESS or WAITING to RESOLVED |
| `POST /tickets/:id/transfers` `{ toUserId, note?, isEscalation? }` | owner | 201 ticket detail |
| `POST /tickets/:id/transfers/:transferId/accept` | receiver | 200 ticket detail |
| `POST /tickets/:id/transfers/:transferId/reject` `{ reason }` | receiver | 200 ticket detail |
| `POST /tickets/:id/transfers/:transferId/withdraw` | current owner (normally the sender; the admin after a hand-over) | 200 ticket detail |
| `GET /tickets/:id/transfer-candidates?search=&isEscalation=` | owner | 200 `{ items }` |
| `GET /tickets/incoming/count` | any signed-in user | 200 `{ count }` |
| `POST /tickets/:id/comments` `{ body }` | anyone who can see the ticket | 201 ticket detail |
| `POST /tickets/:id/reopen` `{ reason }` | resolver, or admin override | 200 ticket detail |
| `GET /settings/ticket-visibility` | Super Admin, Director | 200 `{ roles, updatedAt, updatedBy }` |
| `GET /settings/ticket-visibility/me` | Any signed-in user | 200 `{ canSeeAllTickets }` (used to show or hide the All tickets menu item) |
| `PUT /settings/ticket-visibility` `{ roles }` | Super Admin only | 200 same shape |

### Create

Body: `type` (required, `MACHINE` or `GENERAL`), `title` (trimmed, 1-200), `description` (trimmed, 1-5000), `machineCode` (max 32; **required when `type` is `MACHINE`**, 400 otherwise; optional for `GENERAL`), optional `posIds` (array of at most 10 strings, each trimmed, 1-64 letters, digits, hyphens or underscores; case-insensitive duplicates are dropped keeping the first spelling; stored in `ticket_pos_ids` in the same transaction; not validated against the dashboard yet, a Phase 5 item), `customerName` (max 255), `customerPhone` (max 32), `organizationId` (uuid).

- The ticket number is `SD-` plus a 6-digit counter (`SD-000001`), taken inside the same transaction from a locked counter row. The creator is the owner and a participant, status OPEN, and a `CREATED` event is written.
- Organization: Super Admin must send `organizationId` (400 `organizationId is required`, 404 if it does not exist). Everyone else uses their own; sending another organization's id gives 403.
- `machineCode` must exist in that organization (400 `Unknown machine code for this organization`). A refiller also needs an active assignment to it (403). A refiller may create a ticket with no machine.

### List

- `view=mine`: tickets the actor owns. `view=all`: every ticket the actor can see.
- `view=all` by a master user (Super Admin, Director) needs `organizationId` (400 if missing); only that organization's visible tickets are returned.
- Others may omit `organizationId` (results then include tickets from other organizations they take part in). Sending another organization's id gives 403.
- `view=incoming`: tickets with a PENDING transfer to the actor (needs no `organizationId`; if sent it just narrows the list).
- `status` filters by status; `type` (`MACHINE` or `GENERAL`, 400 otherwise) filters by type. `search` is word based: every word (max 8, any order, case-insensitive) must appear in the number or the title (`%` and `_` are literal), or be the start of the ticket's machine code or of one of its POS IDs (prefix match, parameterised).
- Ordered by last update, newest first. Item: `{ id, number, title, status, waitingReason, type, machineCode, posIds, organization {id,name}, owner {id,fullName}, createdBy {id,fullName}, pendingTransfer, createdAt, updatedAt }`.
- `pendingTransfer` (list items and detail) is `null` or `{ id, fromUser {id,fullName,role}, toUser {id,fullName,role}, isEscalation, note, createdAt }`. The list loads it with one extra query per page.

### Detail

All ticket fields (including `type` and `posIds`) plus `organization`, `owner`, `createdBy`, `resolvedBy` (null until resolved; each `{ id, fullName, role, organization {id,name} }`), `comments` (`{ id, body, createdAt, author, fromDirector }`, author includes role; `fromDirector` is true when the author is the Director, so the UI can highlight it), `transfers` (`{ id, fromUser {id,fullName,role}, toUser {id,fullName,role}, isEscalation, note, status, responseReason, createdAt, respondedAt }`), `events` (oldest first, `{ id, type, details, createdAt, actor }`) and `pendingTransfer` and `allowedActions`: the actions from `start`, `wait`, `resume`, `resolve`, `transfer`, `withdraw`, `accept`, `reject`, `comment`, `reopen` the actor may take right now. `comment` is always listed (the detail is only returned to people who can see the ticket). `reopen` is listed on RESOLVED tickets for the resolver and for admins who may override (see below). The owner gets `transfer` (not RESOLVED, no pending transfer) and, while a transfer is pending, `withdraw` but not `resolve`. The receiver of a pending transfer gets `accept` and `reject`. The UI shows "Transferred by Director" when `fromUser.role` is `DIRECTOR`.

### Status actions

Each action runs in a transaction that locks the ticket row, re-checks the state and appends one history event (`STARTED`, `WAITING {reason, note}`, `RESUMED`, `RESOLVED {outcome}`).
`wait` needs `reason` (`PART`, `CLIENT_OR_PARTNER`, `APPROVAL`, `OTHER_TEAM`) and an optional note (max 500). `resolve` needs `outcome` (trimmed, 1-500) and records who resolved and when.

### Comments

`POST /tickets/:id/comments` body `{ body }` (trimmed, 1-2000). Anyone who can see the ticket may comment in any status, including RESOLVED, a pending receiver and the Director. 404 if not visible, 400 on a bad body. The ticket row is locked; the comment and a `COMMENTED {commentId}` event are written in one transaction. There is no edit or delete route (those paths return 404).

### Reopen

`POST /tickets/:id/reopen` body `{ reason }` (trimmed, 1-500), 200 ticket detail. Order of checks: 404 if not visible; 409 `Only a resolved ticket can be reopened`; 403 `Only the person who resolved this ticket, or an admin, can reopen it`.
- Allowed for the resolver (event `REOPENED`), or as an override (event `REOPENED_BY_OVERRIDE`) for the Super Admin on any ticket and for an ADMIN or MANAGER of the ticket's own organization. The Director cannot override. The rule is the pure function `reopenRight` in `ticket-access.ts`, used by both the service and `allowedActions`.
- Effects: status IN_PROGRESS; owner is the resolver if still active, otherwise the actor; outcome, resolved by, resolved at and waiting fields cleared; the new owner becomes a participant. Event details `{ reason, previousOutcome, resolvedById, newOwnerId }`.

### Visibility setting

`GET /settings/ticket-visibility` (Super Admin or Director, others 403) returns `{ roles, updatedAt, updatedBy: {id, fullName} | null }`, where `roles` are the roles that see all tickets in their scope.
`PUT /settings/ticket-visibility` body `{ roles }` (Super Admin only; a client-org ADMIN, the Director and everyone else get 403). Each value must be `ADMIN`, `MANAGER` or `STAFF` (400 otherwise; duplicates removed; an empty list is allowed). `DIRECTOR` is always added to the stored value. Sets `updated_by`. The setting is read from the database on every request, so the change applies immediately.

### Transfers and escalation

A transfer is a proposal: the sender stays owner until the receiver accepts. At most one transfer per ticket is PENDING (unique generated key in the database; a clash is also mapped to 409). Every action locks the ticket row, then the transfer row, in one transaction and re-checks the status.

**Rank** (for escalation): STAFF and REFILLER 1; MANAGER and ADMIN of a client org 2; Super Admin 3; DIRECTOR 4.

`POST /tickets/:id/transfers` body: `toUserId` (uuid), `note` (trimmed, max 1000), `isEscalation` (boolean, default false).
- 404 if the ticket is not visible, 403 `Only the owner can do this` if not the owner (this also stops a receiver from passing on before accepting).
- 409 if RESOLVED, or `A transfer is already pending`.
- 400 `This person cannot receive this ticket` unless the target exists, is active, is not the sender, belongs to the ticket's organization or to the parent organization (24buy7), is not a REFILLER, and is not the DIRECTOR (unless `isEscalation`).
- 400 `An escalation must go to someone more senior` if `isEscalation` and the target's rank is not higher than the sender's.
- 400 `A note is required when passing on a ticket you received` if the sender became owner through an accepted transfer on this ticket.
- Effects: PENDING transfer row; the receiver becomes a participant (so they can see the ticket, even from another organization); event `TRANSFER_REQUESTED {transferId, toUserId, toUserName, isEscalation, note}`. Owner and status do not change; the owner can still start, wait and resume but not resolve or start another transfer.

`accept`: only the receiver (403 for anyone else, 404 if the transfer is not on this ticket). 409 if not PENDING. Owner becomes the receiver, status OPEN, waiting reason and note cleared; event `TRANSFER_ACCEPTED {transferId, fromUserId}`.
`reject` `{ reason }` (trimmed, 1-500): only the receiver; 409 if not PENDING. Owner unchanged; event `TRANSFER_REJECTED {transferId, reason}`.
`withdraw`: only the ticket's current owner (normally the sender; after a deactivation hand-over, the admin who now owns it). The receiver cannot withdraw (403); 409 if not PENDING. Event `TRANSFER_WITHDRAWN {transferId}`.
### Customer Support team transfers

When a REFILLER of the parent organization (24buy7) creates a ticket, the same transaction inserts a PENDING transfer with `toUserId = null`, `toTeam = 'CUSTOMER_SUPPORT'` and the event `TRANSFER_REQUESTED {transferId, toTeam, toTeamName, automatic: true, isEscalation: false, note: null}`. Other refillers and all other users are not routed. A database CHECK keeps exactly one of `to_user_id` and `to_team` set while PENDING.
- `pendingTransfer` and each entry of `transfers` carry `toUser` (null for a team transfer) and `toTeam` (`'CUSTOMER_SUPPORT'` or null).
- **Incoming** (`view=incoming`) and `GET /tickets/incoming/count` include team transfers for every active user with `isCustomerSupport`, and for nobody else.
- `accept`: only a Customer Support user (403 otherwise; 404 if they cannot see the ticket). The first one wins: the ticket row and the transfer row are locked, the loser gets 409 `This transfer has already been answered`. The accepting person is written to `to_user_id`, becomes owner and a participant; event `TRANSFER_ACCEPTED`.
- `reject` and `withdraw`: 403 `A Customer Support transfer cannot be rejected or withdrawn...`. Customer Support closes non-issues by accepting and resolving with an outcome.
- While the team transfer is PENDING the sender (refiller) keeps ownership but `allowedActions` is `['comment']`; `start`, `wait`, `resume`, `resolve`, `transfer` return 403 `This ticket is waiting for Customer Support to pick it up`. Customer Support sees `['accept', 'comment']`.

Accept and reject are for the receiver only (403 otherwise). When accept and withdraw race, one wins and the other gets 409.

`GET /tickets/:id/transfer-candidates`: owner only (404 / 403 as above). Up to 20 people ordered by name, `{ id, fullName, email, role, organization {id,name} }`, using the same eligibility function as the POST (including the rank filter when `isEscalation=true`). `search` is word based: every word (max 8, any order) must appear in the full name or email (`%` and `_` literal). `isEscalation` must be `true` or `false` (400 otherwise).

### Deactivating a user who owns open tickets

`GET /users/:id/open-work` returns `{ ownedOpenTickets, pendingIncomingTransfers }` (open = not RESOLVED). It is allowed for whoever may deactivate that user (same rule as `PATCH /users/:id` with `isActive: false`: 404 if the user is not visible, 403 otherwise, including for yourself). The UI uses it for the confirm message.

When `PATCH /users/:id` changes `isActive` from true to false, in the same transaction:
- every non-RESOLVED ticket owned by that user moves to the acting admin (status unchanged), the admin is added as a participant, and event `REASSIGNED { fromUserId, fromUserName, toUserId, reason: 'OWNER_DEACTIVATED' }` is recorded (actor = admin);
- every PENDING transfer to that user becomes REJECTED with response reason `Receiver was deactivated`; event `TRANSFER_REJECTED { transferId, reason, automatic: true }`; the sender keeps the ticket;
- PENDING transfers from that user stay pending (the admin now owns the ticket and may withdraw it).
Nothing is assigned to anyone else; the admin sends each ticket on with a normal transfer. Reactivating a user changes no tickets.

### Retention

`TicketRetentionService` runs at startup and every 24 hours. It deletes tickets with status RESOLVED whose `resolved_at` is more than 6 calendar months (UTC) before now; comments, events, transfers and participants are deleted with them (ON DELETE CASCADE). Reopening clears `resolved_at`, so reopened, open, in-progress and waiting tickets are never deleted. There is no HTTP endpoint.

## Error codes

| Code | When |
|---|---|
| 400 | Validation failed, unknown machine code, missing `organizationId` for a master user; transfer target not allowed, escalation not senior, missing pass-on note, missing reject reason |
| 403 | Reopen by someone who is not the resolver or an allowed admin; settings read/write by the wrong role; Director creating a ticket; another organization's id; refiller on an unassigned machine; `Only the owner can do this`; not the receiver / sender of a transfer |
| 404 | Ticket not visible to the actor (or does not exist); organization not found |
| 409 | `Only a resolved ticket can be reopened`; action not allowed in the current status; `A transfer is pending` when resolving; `A transfer is already pending`; transfer already answered; transferring a RESOLVED ticket |

## Refillers and team routing (2026-12-12)

- A REFILLER may only create tickets and comment. `allowedActions` is `['comment']` for them (even as owner, even on a resolved ticket) and start, wait, resume, resolve, transfer, withdraw, accept, reject and reopen return 403 `Refillers can only raise tickets and comment`.
- A refiller's new ticket gets an automatic PENDING team transfer in the same transaction: `toTeam` `CUSTOMER_SUPPORT` for 24buy7 refillers, `ORG_MANAGEMENT` for refillers of any other organization (receivers: active ADMIN and MANAGER users of the ticket's own organization only). The `TRANSFER_REQUESTED` event carries `{ automatic: true, toTeam, toTeamName }`. Members see it in Incoming and the count and may open the ticket; the first to accept becomes owner (the loser gets 409). Team transfers cannot be rejected or withdrawn (403). The `CREATED` event details are now `{ type }`.
