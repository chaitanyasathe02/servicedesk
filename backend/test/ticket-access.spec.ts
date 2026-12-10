import { UserRole } from '../src/users/user-role';
import {
  allowedActions,
  canSeeAllTickets,
  isOwner,
  rankOf,
  seeAllScope,
  transferTargetProblem,
} from '../src/tickets/ticket-access';
import { TicketStatus } from '../src/tickets/ticket-enums';

const actor = (role: UserRole, isParent = false) => ({
  id: `${role}-${isParent}`,
  role,
  organizationId: isParent ? 'parent' : 'client',
  organization: { id: isParent ? 'parent' : 'client', isParent },
});

describe('ticket access rules', () => {
  const listed = [UserRole.ADMIN, UserRole.MANAGER];

  it('the Director always sees all tickets, even if not listed', () => {
    expect(canSeeAllTickets(actor(UserRole.DIRECTOR, true), [])).toBe(true);
    expect(seeAllScope(actor(UserRole.DIRECTOR, true), [])).toBe('ALL_ORGANIZATIONS');
  });

  it('listed roles see all in their scope; unlisted roles do not', () => {
    expect(seeAllScope(actor(UserRole.ADMIN, true), listed)).toBe('ALL_ORGANIZATIONS');
    expect(seeAllScope(actor(UserRole.MANAGER), listed)).toBe('OWN_ORGANIZATION');
    expect(seeAllScope(actor(UserRole.ADMIN), listed)).toBe('OWN_ORGANIZATION');
    expect(seeAllScope(actor(UserRole.STAFF), listed)).toBe('NONE');
    expect(seeAllScope(actor(UserRole.ADMIN, true), [])).toBe('NONE');
  });

  it('a refiller never gets see-all, even if listed', () => {
    expect(canSeeAllTickets(actor(UserRole.REFILLER), [UserRole.REFILLER])).toBe(false);
  });

  it('isOwner compares ids', () => {
    expect(isOwner({ id: 'a' }, { ownerId: 'a' })).toBe(true);
    expect(isOwner({ id: 'a' }, { ownerId: 'b' })).toBe(false);
  });

  it('allowed actions follow status, ownership and pending transfers', () => {
    const owner = { id: 'a' };
    const ticket = (status: TicketStatus) => ({ ownerId: 'a', status });
    const pending = { fromUserId: 'a', toUserId: 'b' };
    expect(allowedActions(owner, ticket(TicketStatus.OPEN), null)).toEqual(['start', 'resolve', 'transfer']);
    expect(allowedActions(owner, ticket(TicketStatus.IN_PROGRESS), null)).toEqual(['wait', 'resolve', 'transfer']);
    expect(allowedActions(owner, ticket(TicketStatus.WAITING), null)).toEqual(['resume', 'resolve', 'transfer']);
    expect(allowedActions(owner, ticket(TicketStatus.RESOLVED), null)).toEqual([]);
    expect(allowedActions(owner, ticket(TicketStatus.OPEN), pending)).toEqual(['start', 'withdraw']);
    expect(allowedActions({ id: 'c' }, ticket(TicketStatus.OPEN), null)).toEqual([]);
  });

  it('the receiver of a pending transfer may accept or reject, nothing else', () => {
    const ticket = { ownerId: 'a', status: TicketStatus.OPEN };
    const pending = { fromUserId: 'a', toUserId: 'b' };
    expect(allowedActions({ id: 'b' }, ticket, pending)).toEqual(['accept', 'reject']);
    expect(allowedActions({ id: 'c' }, ticket, pending)).toEqual([]);
  });

  it('ranks: staff and refiller 1, manager and client admin 2, Super Admin 3, Director 4', () => {
    expect(rankOf(actor(UserRole.STAFF))).toBe(1);
    expect(rankOf(actor(UserRole.REFILLER))).toBe(1);
    expect(rankOf(actor(UserRole.MANAGER))).toBe(2);
    expect(rankOf(actor(UserRole.ADMIN))).toBe(2);
    expect(rankOf(actor(UserRole.ADMIN, true))).toBe(3);
    expect(rankOf(actor(UserRole.DIRECTOR, true))).toBe(4);
  });

  describe('transferTargetProblem', () => {
    const party = (role: UserRole, isParent = false, isActive = true, id?: string) => ({
      ...actor(role, isParent),
      id: id ?? `t-${role}-${isParent}`,
      isActive,
    });
    const sender = actor(UserRole.STAFF, true);
    const check = (target: ReturnType<typeof party>, ticketOrg = 'client', escalate = false) =>
      transferTargetProblem(sender, target, ticketOrg, escalate);

    it('allows a colleague in the ticket organization and anyone in the parent organization', () => {
      expect(check(party(UserRole.STAFF))).toBeNull();
      expect(check(party(UserRole.STAFF, true), 'other')).toBeNull();
    });

    it('rejects self, inactive, refillers, other organizations and the Director (unless escalating)', () => {
      expect(check({ ...party(UserRole.STAFF, true), id: sender.id })).toBe('CANNOT_RECEIVE');
      expect(check(party(UserRole.STAFF, false, false))).toBe('CANNOT_RECEIVE');
      expect(check(party(UserRole.REFILLER))).toBe('CANNOT_RECEIVE');
      expect(check(party(UserRole.STAFF), 'elsewhere')).toBe('CANNOT_RECEIVE');
      expect(check(party(UserRole.DIRECTOR, true))).toBe('CANNOT_RECEIVE');
      expect(check(party(UserRole.DIRECTOR, true), 'client', true)).toBeNull();
    });

    it('an escalation must go to a higher rank', () => {
      expect(check(party(UserRole.STAFF), 'client', true)).toBe('NOT_MORE_SENIOR');
      expect(check(party(UserRole.MANAGER), 'client', true)).toBeNull();
    });
  });
});
