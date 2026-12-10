import { UserRole } from '../src/users/user-role';
import { allowedActions, canSeeAllTickets, isOwner, seeAllScope } from '../src/tickets/ticket-access';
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
    expect(allowedActions(owner, ticket(TicketStatus.OPEN), false)).toEqual(['start', 'resolve']);
    expect(allowedActions(owner, ticket(TicketStatus.IN_PROGRESS), false)).toEqual(['wait', 'resolve']);
    expect(allowedActions(owner, ticket(TicketStatus.WAITING), false)).toEqual(['resume', 'resolve']);
    expect(allowedActions(owner, ticket(TicketStatus.RESOLVED), false)).toEqual([]);
    expect(allowedActions(owner, ticket(TicketStatus.OPEN), true)).toEqual(['start']);
    expect(allowedActions({ id: 'b' }, ticket(TicketStatus.OPEN), false)).toEqual([]);
  });
});
