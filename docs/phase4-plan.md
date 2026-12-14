# Phase 4 plan: approvals and the Director overview

Approved by the user on 2026-12-12 ("go with your recommendations").

## 1. Decisions

From AGENTS.md section 5 (confirmed earlier):
- Approvals are optional on any ticket and never required.
- The owner asks a named approver: Operations Head, Finance Head or Director.
- The approver answers Approve or Reject, always with a reason. The owner keeps the ticket.
- The owner can record a verbal approval instead. The system records who approved but does not enforce any order of approvers.

Decided 2026-12-12:
1. **Approvers.** A Super Admin marks 24buy7 users as approvers, each with a title: Operations Head or Finance Head. It works like the Customer Support tick. The Director is always an approver; refillers never are.
2. **Status.** Requesting approval moves the ticket to WAITING with the reason APPROVAL automatically, unless it is already WAITING. The owner resumes it when they are ready; answers do not change the status.
3. **Several at once.** A ticket may have several open requests, but at most one open request per approver.
4. **Working hours** for the "Not picked up" alert: Monday to Saturday, 10:00 to 19:00 India time (Asia/Kolkata). Sunday is an off day and does not count. Tickets and transfers can still arrive at any hour; only the waiting clock pauses outside working hours. Holidays are ignored for now. The threshold, 4 working hours, is a setting the Super Admin can change.

PROPOSED (the user gave no preference; change on request):
- **Scope.** Approvals are for 24buy7 tickets only for now. Asking 24buy7 approvers about client-company tickets can be added later.
- **Answers are final.** An approver cannot change an answer. The owner can send a new request.
- **Who sees what.** An approver can open the tickets they are asked about, and is added as a participant when the request is made. History records every request and answer.
- **Cancelling.** The owner can cancel an open request with a reason. The cancellation is recorded.

## 2. Steps (each verified before the next)

0. **Housekeeping.** Finish the Phase 3 docs (API, architecture). Mark Phase 4 as current in AGENTS.md.
1. **Approvers.** A migration adds the approver title to users. The Super Admin sets it in Create and Edit user, and the backend enforces the guardrails. Tests.
2. **Requests and answers.**
   - A table for approval requests, plus the API to request, answer and cancel. All of it is transactional, with row locks so that two answers cannot both win.
   - An Approvals page for approvers, with a count badge.
   - Tests, including cross-organization access, which must fail.
3. **Verbal approval.** The owner records "Approved verbally by <approver>" with a note; history marks it as owner-recorded. Tests.
4. **Director overview.**
   - Open tickets by status and by organization.
   - Pending escalations.
   - Approvals waiting for the Director.
   - "Not picked up": transfers waiting more than the threshold, in working hours.
   - The oldest open tickets.
   - Tests for the working-hours calculation.
5. **Seed, screens, docs.** Demo approvals in the seed, a browser check, and the decision log and API docs.

Not in Phase 4: notifications (email, WhatsApp), holidays calendar, reports, SLAs.

## 3. Changes from the Director review (2026-12-14)

Feedback from the boss's demo, clarified with the user on 2026-12-14. These come before Phase 4 step 2, in this order.

A. **Accept section at the top.** On the ticket page, the whole "waiting for you to accept" section (Accept, Reject, Transferred by Director highlight) moves to the top. Frontend only.

B. **Super Admin sees all logins.** The users list shows every organization in one list when no organization is chosen, with an Organization column and a filter. Backend: a master user may omit `organizationId`. Other users keep their own scope only. Tests.

C. **Organizations page (points 5 and 7).** Super Admin only. Lists organizations and creates a new one together with its first admin (name, email, password) in one transaction. Both succeed or neither. Tests: only a Super Admin can do it; a duplicate name or email fails cleanly.

D. **Client companies see all their tickets (point 4).** In a client organization (not 24buy7), every ADMIN, MANAGER and STAFF user sees all of that organization's tickets. Refillers are unchanged (only tickets for their assigned machines). 24buy7 is unchanged (the visibility flag still decides). Tests, including cross-organization access, which must fail. Updates AGENTS.md sections 5 and 6 and the decision log.

E. **Approvers in client companies (point 6).** Every ADMIN and MANAGER of a client organization is an approver for that organization's tickets. 24buy7 keeps Operations Head, Finance Head and Director. OPEN: the boss to confirm which client decisions need approval; if none, approvals stay 24buy7-only for now. Built as part of step 2.

F. **Client admin: products and refilling status (point 3).** Moved to Phase 5. The dashboard already has this data; the user will provide the details during integration. Machines and tickets for client admins already work.

G. **Director edits users; email and organization changes** (requested 2026-12-14). Decided with the user:
   - The Director can **edit** any user in any organization: name, role, active, password, email, organization. He still cannot **create** users (Super Admin and client admins do that), and Director accounts are still not editable in the app.
   - **Email change:** Director and Super Admin only. The new email must be unused. The user is signed out everywhere (refresh tokens revoked) and logs in with the new email and the same password. Recorded in the log.
   - **Organization move:** Director and Super Admin only. Blocked while the user owns open tickets or has a pending transfer (sent or received); the error lists the tickets to hand over first. Leaving 24buy7 clears the Customer Support flag and the approver title. Role rules apply in the new organization (for example, ADMIN in 24buy7 is Super Admin).
   - Client admins and managers are unchanged: they cannot change email or organization.
   - Tests: Director can edit, cannot create; Super Admin can change email and organization; client admin cannot; duplicate email fails; a move with open work fails; old sessions stop working after an email change.
   - Updates AGENTS.md section 6 and the decision log.
