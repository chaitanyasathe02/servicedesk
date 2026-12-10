# Phase 3 API contract (steps 1-2: create, view, list, status actions)

All routes are under `/api` and need `Authorization: Bearer <accessToken>`. Errors use `{ statusCode, message, error }`.
Transfers, comments, reopen and the settings screen come in later steps.

## Who can see a ticket

A ticket is visible to the actor if ANY of these is true:

1. **See-all.** The Director always sees every ticket in every organization. Other roles listed in the setting `see_all_tickets_roles` (stored in `app_settings`, default `DIRECTOR, ADMIN, MANAGER`) see every ticket: Super Admin in all organizations, anyone else in their own organization. A REFILLER never gets see-all, even if listed. Unknown values in the setting are ignored.
2. **Participant.** The actor created, owned or was sent the ticket (row in `ticket_participants`). Works across organizations.
3. **Refiller on a machine.** The ticket is in the refiller's organization and its machine code has an active assignment (not ended) to that refiller.

A ticket the actor cannot see returns **404**, never 403.

## Endpoints

| Method and path | Who | Result |
|---|---|---|
| `POST /tickets` | everyone except the Director | 201 ticket detail |
| `GET /tickets?view=&status=&search=&organizationId=&page=&pageSize=` | any signed-in user | 200 `{ items, total, page, pageSize }` |
| `GET /tickets/:id` | anyone who can see it | 200 ticket detail |
| `POST /tickets/:id/start` | owner | 200 ticket detail, OPEN to IN_PROGRESS |
| `POST /tickets/:id/wait` `{ reason, note? }` | owner | 200, IN_PROGRESS to WAITING |
| `POST /tickets/:id/resume` | owner | 200, WAITING to IN_PROGRESS |
| `POST /tickets/:id/resolve` `{ outcome }` | owner | 200, OPEN, IN_PROGRESS or WAITING to RESOLVED |

### Create

Body: `title` (trimmed, 1-200), `description` (trimmed, 1-5000), optional `machineCode` (max 32), `customerName` (max 255), `customerPhone` (max 32), `organizationId` (uuid).

- The ticket number is `SD-` plus a 6-digit counter (`SD-000001`), taken inside the same transaction from a locked counter row. The creator is the owner and a participant, status OPEN, and a `CREATED` event is written.
- Organization: Super Admin must send `organizationId` (400 `organizationId is required`, 404 if it does not exist). Everyone else uses their own; sending another organization's id gives 403.
- `machineCode` must exist in that organization (400 `Unknown machine code for this organization`). A refiller also needs an active assignment to it (403). A refiller may create a ticket with no machine.

### List

- `view=mine`: tickets the actor owns. `view=all`: every ticket the actor can see.
- `view=all` by a master user (Super Admin, Director) needs `organizationId` (400 if missing); only that organization's visible tickets are returned.
- Others may omit `organizationId` (results then include tickets from other organizations they take part in). Sending another organization's id gives 403.
- `status` filters by status. `search` matches the number or the title (`%` and `_` are literal).
- Ordered by last update, newest first. Item: `{ id, number, title, status, waitingReason, machineCode, organization {id,name}, owner {id,fullName}, createdBy {id,fullName}, createdAt, updatedAt }`.

### Detail

All ticket fields plus `organization`, `owner`, `createdBy`, `resolvedBy` (null until resolved; each `{ id, fullName, role, organization {id,name} }`), `comments` (`{ id, body, createdAt, author }`, author includes role), `transfers` (`{ id, fromUser, toUser, isEscalation, note, status, responseReason, createdAt, respondedAt }`), `events` (oldest first, `{ id, type, details, createdAt, actor }`) and `allowedActions`: the actions from `start`, `wait`, `resume`, `resolve` the actor may take right now (empty for non-owners; `resolve` is left out while a transfer is pending).

### Status actions

Each action runs in a transaction that locks the ticket row, re-checks the state and appends one history event (`STARTED`, `WAITING {reason, note}`, `RESUMED`, `RESOLVED {outcome}`).
`wait` needs `reason` (`PART`, `CLIENT_OR_PARTNER`, `APPROVAL`, `OTHER_TEAM`) and an optional note (max 500). `resolve` needs `outcome` (trimmed, 1-500) and records who resolved and when.

## Error codes

| Code | When |
|---|---|
| 400 | Validation failed, unknown machine code, missing `organizationId` for a master user |
| 403 | Director creating a ticket; another organization's id; refiller on an unassigned machine; `Only the owner can do this` |
| 404 | Ticket not visible to the actor (or does not exist); organization not found |
| 409 | Action not allowed in the current status; `A transfer is pending` when resolving |
