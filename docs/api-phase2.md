# Phase 2 API contract

All routes are under `/api`. Errors always use `{ statusCode, message, error }`.
`PublicUser` = `{ id, email, fullName, role, isActive, isCustomerSupport, organization: { id, name, isParent } }`. Never return password hashes or token hashes.

Authenticated routes need `Authorization: Bearer <accessToken>`. The user is reloaded from the database on every request; an inactive user gets 401.

## Who can do what

| Actor | See users | Create/edit users | See machines | Create orgs |
|---|---|---|---|---|
| Super Admin (24buy7 ADMIN, master) | all orgs | any org, any role (no second parent org) | all | yes |
| 24buy7 DIRECTOR (master) | all orgs | no | all | no |
| Org ADMIN / MANAGER | own org | own org, any non-master role | own org | no |
| STAFF | own org, read-only | no | own org | no |
| REFILLER | only self | no | only machines assigned to them (read from the main dashboard) | no |

"Master role" = ADMIN or DIRECTOR in the parent org.
- **Super Admin access** (creating, promoting to, editing, deactivating or demoting a parent-org ADMIN) is granted and managed **only by the Director**. This is the Director's only write power over users.
- **DIRECTOR** accounts cannot be created or changed through the API. They come from setup or seed.
- Any user may `PATCH` their **own** `fullName` and `password`, but never their own `role` or `isActive` (403).
A resource outside the actor's scope returns **404** when it is fetched by id or code (do not reveal it exists), and **403** when the actor explicitly asks to act on or filter by another organization.

## Organization selection and pagination (applies to every list below)

- **Master users** must send `organizationId` on `GET /users` and `GET /machines`. If it is missing: 400 `organizationId is required`. There is no "all organizations" list.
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
| `GET /organizations?search=&page=&pageSize=` | any signed-in user | Paginated `{ items, total, page, pageSize }`. Master: all orgs, parent first then by name, `search` is word based: every word (max 8, any order) must appear in the name. Others: only their own. Each item: `{ id, name, isParent, mainAdmin, admins }` |
| `GET /organizations/:id` | any signed-in user | Same item shape. 404 outside scope. |
| `POST /organizations` `{ name, firstAdmin: { fullName, email, password } }` | Super Admin | 201 org item (with `mainAdmin`), always `isParent: false`. The org and its first ADMIN are created in one transaction. 409 if the name exists (case-insensitive) or the email is in use; nothing is created. (Changed 2026-12-14.) |

`admins` = active ADMIN and MANAGER users of that org: `[{ id, fullName, email, role }]`, ADMIN first, then oldest first. `mainAdmin` = `admins[0]` or `null`.

## Users

| Method and path | Result |
|---|---|
| `GET /users?organizationId=&role=&page=&pageSize=` | Paginated, per the table above, ordered by fullName. Optional `role` filter (used by the refiller picker). |
| `GET /users/:id` | 200 or 404 if outside scope |
| `POST /users` `{ email, password (min 8), fullName, role, organizationId?, isCustomerSupport? }` | 201 `PublicUser`. `organizationId` defaults to the actor's org. 403 if outside scope or broader than the actor. 409 `Email already in use`. |
| `PATCH /users/:id` `{ fullName?, role?, isActive?, isCustomerSupport?, password?, currentPassword? }` | Changing **your own** password requires the correct `currentPassword` (400 if it is missing or wrong, and nothing changes). An admin resetting someone else's password does not need it. |
| |  200 `PublicUser`. Same guardrails as create, applied to the target and the new role. Cannot deactivate yourself (400). `isCustomerSupport` (create and update): only a Super Admin may send it (403 otherwise, even for `false`); setting it to `true` is refused (403) unless the target is in the parent organization and is not a REFILLER or DIRECTOR; changing a Customer Support user to a REFILLER role without clearing it is 400. Deactivating or changing the password revokes the user's refresh tokens. |

## Machines (through `DashboardDataProvider`)

| Method and path | Result |
|---|---|
| `GET /machines?organizationId=&page=&pageSize=` | Paginated `{ machineCode, displayName, location, organizationId }`, ordered by code, scoped as above. A refiller gets only actively assigned machines. |
| `GET /machines/:code` | 200 or 404 if not visible |
| `GET /machines/:code/orders` | Mock orders `[{ orderId, machineCode, productName, amount, status, createdAt }]`, same scoping |

## Refiller assignments

Not managed here. The main dashboard owns them; ServiceDesk reads them through `DashboardDataProvider.listMachineCodesForRefiller`. `/api/assignments*` returns 404. The `refiller_machine_assignments` table is mock sample data filled by the seed.

A user who is not an active REFILLER returns 400.
