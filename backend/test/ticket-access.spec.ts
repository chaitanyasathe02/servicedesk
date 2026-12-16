import { UserRole } from '../src/users/user-role';
import {
  allowedActions,
  canSeeAllTickets,
  isOwner,
  reopenRight,
  seeAllScope,
  transferTargetProblem,
} from '../src/tickets/ticket-access';
import { TicketStatus, TransferTeam } from '../src/tickets/ticket-enums';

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

  it('in 24buy7, listed roles see all tickets; unlisted roles do not', () => {
    expect(seeAllScope(actor(UserRole.ADMIN, true), listed)).toBe('ALL_ORGANIZATIONS');
    expect(seeAllScope(actor(UserRole.STAFF, true), listed)).toBe('NONE');
    expect(seeAllScope(actor(UserRole.ADMIN, true), [])).toBe('NONE');
  });

  it('in a client company, admins, managers and staff see all of their own company, whatever the setting', () => {
    for (const role of [UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF]) {
      expect(seeAllScope(actor(role), listed)).toBe('OWN_ORGANIZATION');
      expect(seeAllScope(actor(role), [])).toBe('OWN_ORGANIZATION');
    }
    expect(seeAllScope(actor(UserRole.REFILLER), [UserRole.REFILLER])).toBe('NONE');
  });

  it('a refiller never gets see-all, even if listed', () => {
    expect(canSeeAllTickets(actor(UserRole.REFILLER), [UserRole.REFILLER])).toBe(false);
  });

  it('isOwner compares ids', () => {
    expect(isOwner({ id: 'a' }, { ownerId: 'a' })).toBe(true);
    expect(isOwner({ id: 'a' }, { ownerId: 'b' })).toBe(false);
  });

  it('allowed actions follow status, ownership and pending transfers; everyone may comment', () => {
    const owner = { ...actor(UserRole.STAFF), id: 'a' };
    const other = { ...actor(UserRole.STAFF), id: 'c' };
    const ticket = (status: TicketStatus) => ({ ownerId: 'a', status, organizationId: 'client', resolvedById: null });
    const pending = { fromUserId: 'a', toUserId: 'b', toTeam: null };
    expect(allowedActions(owner, ticket(TicketStatus.OPEN), null)).toEqual(['start', 'resolve', 'transfer', 'comment']);
    expect(allowedActions(owner, ticket(TicketStatus.IN_PROGRESS), null)).toEqual(['wait', 'resolve', 'transfer', 'comment']);
    expect(allowedActions(owner, ticket(TicketStatus.WAITING), null)).toEqual(['resume', 'resolve', 'transfer', 'comment']);
    expect(allowedActions(owner, ticket(TicketStatus.RESOLVED), null)).toEqual(['comment']);
    expect(allowedActions(owner, ticket(TicketStatus.OPEN), pending)).toEqual(['start', 'withdraw', 'comment']);
    expect(allowedActions(other, ticket(TicketStatus.OPEN), null)).toEqual(['comment']);
  });

  it('the receiver of a pending transfer may accept or reject (and comment), nothing else', () => {
    const ticket = { ownerId: 'a', status: TicketStatus.OPEN, organizationId: 'client', resolvedById: null };
    const pending = { fromUserId: 'a', toUserId: 'b', toTeam: null };
    expect(allowedActions({ ...actor(UserRole.STAFF), id: 'b' }, ticket, pending)).toEqual(['accept', 'reject', 'comment']);
    expect(allowedActions({ ...actor(UserRole.STAFF), id: 'c' }, ticket, pending)).toEqual(['comment']);
  });

  it('a pending Customer Support team transfer: sender may only comment, support may accept (never reject)', () => {
    const ticket = { ownerId: 'a', status: TicketStatus.OPEN, organizationId: 'client', resolvedById: null };
    const pending = { fromUserId: 'a', toUserId: null, toTeam: TransferTeam.CUSTOMER_SUPPORT };
    expect(allowedActions({ ...actor(UserRole.REFILLER), id: 'a' }, ticket, pending)).toEqual(['comment']);
    expect(allowedActions({ ...actor(UserRole.STAFF), id: 'c', isCustomerSupport: true, isActive: true }, ticket, pending)).toEqual(['accept', 'comment']);
    expect(allowedActions({ ...actor(UserRole.STAFF), id: 'd' }, ticket, pending)).toEqual(['comment']);
  });

  describe('reopen rule', () => {
    const resolved = { organizationId: 'client', resolvedById: 'resolver' };
    const as = (role: UserRole, isParent = false, id = 'x') => ({ ...actor(role, isParent), id });

    it('the resolver reopens; admins override; others cannot', () => {
      expect(reopenRight(as(UserRole.STAFF, false, 'resolver'), resolved)).toBe('RESOLVER');
      expect(reopenRight(as(UserRole.ADMIN, true), resolved)).toBe('OVERRIDE');
      expect(reopenRight(as(UserRole.ADMIN), resolved)).toBe('OVERRIDE');
      expect(reopenRight(as(UserRole.MANAGER), resolved)).toBe('OVERRIDE');
      expect(reopenRight(as(UserRole.STAFF), resolved)).toBeNull();
      expect(reopenRight(as(UserRole.REFILLER), resolved)).toBeNull();
    });

    it('the Director and managers of other organizations cannot override', () => {
      expect(reopenRight(as(UserRole.DIRECTOR, true), resolved)).toBeNull();
      expect(reopenRight({ ...as(UserRole.MANAGER), organizationId: 'other' }, resolved)).toBeNull();
      expect(reopenRight(as(UserRole.MANAGER, true), resolved)).toBeNull();
    });

    it('allowedActions lists reopen only on RESOLVED tickets for those people', () => {
      const ticket = (status: TicketStatus) => ({ ownerId: 'z', status, ...resolved });
      expect(allowedActions(as(UserRole.STAFF, false, 'resolver'), ticket(TicketStatus.RESOLVED), null)).toEqual(['reopen', 'comment']);
      expect(allowedActions(as(UserRole.MANAGER), ticket(TicketStatus.RESOLVED), null)).toEqual(['reopen', 'comment']);
      expect(allowedActions(as(UserRole.STAFF), ticket(TicketStatus.RESOLVED), null)).toEqual(['comment']);
      expect(allowedActions(as(UserRole.MANAGER), ticket(TicketStatus.OPEN), null)).toEqual(['comment']);
    });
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
      expect(
        transferTargetProblem({ ...sender, reportingPersons: [{ id: 't-DIRECTOR-true' }] }, party(UserRole.DIRECTOR, true), 'client', true),
      ).toBeNull();
    });

    it('an escalation can only go to one of your reporting persons', () => {
      const manager = party(UserRole.MANAGER);
      const withManager = { ...sender, reportingPersons: [{ id: manager.id }, { id: 'someone-else' }] };
      expect(transferTargetProblem(withManager, manager, 'client', true)).toBeNull();
      expect(transferTargetProblem(withManager, party(UserRole.STAFF), 'client', true)).toBe('NOT_YOUR_MANAGER');
      expect(transferTargetProblem(withManager, party(UserRole.DIRECTOR, true), 'client', true)).toBe('NOT_YOUR_MANAGER');
      expect(transferTargetProblem(sender, manager, 'client', true)).toBe('NO_MANAGER');
      expect(transferTargetProblem(withManager, { ...manager, isActive: false }, 'client', true)).toBe('CANNOT_RECEIVE');
    });
  });
});
