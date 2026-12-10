# Phase 2 API contract

All routes are under `/api`. Errors always use `{ statusCode, message, error }`.
`PublicUser` = `{ id, email, fullName, role, isActive, organization: { id, name, isParent } }`. Never return password hashes or token hashes.

Authenticated routes need `Authorization: Bearer <accessToken>`. The user is reloaded from the database on every request; an inactive user gets 401.

## Who can do what

| Actor | See users | Create/edit users | See machines | Manage assignments | Create orgs |
|---|---|---|---|---|---|
| Super Admin (24buy7 ADMIN, master) | all orgs | any org, any role (no second parent org) | all | any org (refiller and machine in same org) | yes |
| 24buy7 DIRECTOR (master) | all orgs | no | all | view only | no |
| Org ADMIN / MANAGER | own org | own org, any non-master role | own org | own org (refiller and machine both in own org) | no |
| STAFF | own org, read-only | no | own org | no | no |
| REFILLER | only self | no | only machines with an active assignment | own assignments, view only | no |

"Master role" = ADMIN or DIRECTOR in the parent org.
- **Super Admin access** (creating, promoting to, editing, deactivating or demoting a parent-org ADMIN) is granted and managed **only by the Director**. This is the Director's only write power over users.
- **DIRECTOR** accounts cannot be created or changed through the API. They come from setup or seed.
- Any user may `PATCH` their **own** `fullName` and `password`, but never their own `role` or `isActive` (403).
A resource outside the actor's scope returns **404** when it is fetched by id or code (do not reveal it exists), and **403** when the actor explicitly asks to act on or filter by another organization.

## Organization selection and pagination (applies to every list below)

- **Master users** must send `organizationId` on `GET /users`, `GET /machines` and `GET /assignments`. If it is missing: 400 `organizationId is required`. There is no "all organizations" list.
- **Everyone else** may omit it (their own org is used). Sending another org's id: 403.
- Lists are paginated: `?page=1&pageSize=50` (default 50, max 100). Response: `{ items, total, page, pageSize }`.

## Auth

| Method and path | Body | Result |
|---|---|---|
| `POST /auth/login` | `{ email, password }` | 200 `{ accessToken, user: PublicUser }` + sets cookie `sd_refresh`. 401 `Invalid email or password` for unknown email, wrong password or inactive user. 429 after `THROTTLE_LIMIT` attempts per IP per minute. |
| `POST /auth/refresh` | cookie `sd_refresh` | 200 `{ accessToken, user }`, rotates the cookie. 401 if missing, unknown, expired or revoked. |
| `POST /auth/logout` | cookie `sd_refresh` | 204, revokes the token, clears the cookie. No access token needed. |
| `GET /auth/me` | — | 200 `PublicUser` |

Cookie: httpOnly, `SameSite=Lax`, path `/api/auth`, `Secure` when `NODE_ENV=production`, max age 7 days.
Access token: JWT, 15 minutes, payload `{ sub: userId }`, signed with `JWT_ACCESS_SECRET`.
Refresh token: 32 random bytes (base64url). Stored only as HMAC-SHA256(`JWT_REFRESH_SECRET`, token), hex, in `refresh_tokens.token_hash`.
Email is trimmed and lowercased on login and create. The `+tag` part is kept.

## Organizations

| Method and path | Who | Result |
|---|---|---|
| `GET /organizations?search=&page=&pageSize=` | any signed-in user | Paginated `{ items, total, page, pageSize }`. Master: all orgs, parent first then by name, `search` matches the name. Others: only their own. Each item: `{ id, name, isParent, mainAdmin, admins }` |
| `GET /organizations/:id` | any signed-in user | Same item shape. 404 outside scope. |
| `POST /organizations` `{ name }` | Super Admin | 201 org, always `isParent: false` |

`admins` = active ADMIN and MANAGER users of that org: `[{ id, fullName, email, role }]`, ADMIN first, then oldest first. `mainAdmin` = `admins[0]` or `null`.

## Users

| Method and path | Result |
|---|---|
| `GET /users?organizationId=&role=&page=&pageSize=` | Paginated, per the table above, ordered by fullName. Optional `role` filter (used by the refiller picker). |
| `GET /users/:id` | 200 or 404 if outside scope |
| `POST /users` `{ email, password (min 8), fullName, role, organizationId? }` | 201 `PublicUser`. `organizationId` defaults to the actor's org. 403 if outside scope or broader than the actor. 409 `Email already in use`. |
| `PATCH /users/:id` `{ fullName?, role?, isActive?, password?, currentPassword? }` | Changing **your own** password requires the correct `currentPassword` (400 if it is missing or wrong, and nothing changes). An admin resetting someone else's password does not need it. |
| |  200 `PublicUser`. Same guardrails as create, applied to the target and the new role. Cannot deactivate yourself (400). Deactivating or changing the password revokes the user's refresh tokens. |

## Machines (through `DashboardDataProvider`)

| Method and path | Result |
|---|---|
| `GET /machines?organizationId=&page=&pageSize=` | Paginated `{ machineCode, displayName, location, organizationId }`, ordered by code, scoped as above. A refiller gets only actively assigned machines. |
| `GET /machines/:code` | 200 or 404 if not visible |
| `GET /machines/:code/orders` | Mock orders `[{ orderId, machineCode, productName, amount, status, createdAt }]`, same scoping |

## Refiller assignments

| Method and path | Result |
|---|---|
| `GET /assignments?organizationId=&refillerId=&machineCode=&includeEnded=true&page=&pageSize=` | Paginated, newest first. Active only unless `includeEnded=true`. Scoped as above. |
| `POST /assignments` `{ refillerId, machineCode }` | ADMIN or MANAGER. Refiller must be an active REFILLER. Refiller and machine must be in the same org, and (unless Super Admin) in the actor's org. 201. 409 if an active assignment already exists. 404 if the refiller or machine is not visible. |
| `POST /assignments/:id/end` | Same permission. Sets `endedAt`, returns 200 with the updated assignment. Never deletes. 409 if already ended. |

Assignment shape: `{ id, refillerId, refillerName, refillerEmail, organizationId, machineCode, assignedAt, endedAt, assignedBy }`.
A user who is not an active REFILLER returns 400.
