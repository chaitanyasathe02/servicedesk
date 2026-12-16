import { INestApplication } from '@nestjs/common';
import { api, createTestApp, login, Session, TEST_PASSWORD } from './helpers';

interface Page<T> {
  items: T[];
}
interface OrgBody {
  id: string;
  name: string;
  isParent: boolean;
}

// In a client company every admin, manager and staff member sees all of that company's tickets.
// Refillers stay limited to their machines; 24buy7 keeps the visibility setting; other companies see nothing.
describe('Client companies see all their own tickets', () => {
  let app: INestApplication;
  let admin: Session;
  let managerG: Session;
  let staffG: Session;
  let staffG2: Session;
  let refillerG: Session;
  let staff24: Session;
  let otherAdmin: Session;

  const ids = async (session: Session, path: string): Promise<string[]> =>
    ((await api(app, session).get(path).expect(200)).body as Page<{ id: string }>).items.map((t) => t.id);

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    refillerG = await login(app, 'ravi.refiller+1@example.com');
    staff24 = await login(app, 'staff@24buy7.test');

    // A second Grabbit staff member who has nothing to do with the ticket.
    const email = `staffg2.${Date.now()}@example.com`;
    await api(app, managerG)
      .post('/users', { email, password: TEST_PASSWORD, fullName: 'Second Staff', role: 'STAFF' })
      .expect(201);
    staffG2 = await login(app, email);

    // The admin of another client company.
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as Page<OrgBody>;
    const other = orgs.items.find((o) => !o.isParent && o.name !== 'Grabbit Demo')!;
    const otherEmail = `otheradmin.${Date.now()}@example.com`;
    await api(app, admin)
      .post('/users', { email: otherEmail, password: TEST_PASSWORD, fullName: 'Other Admin', role: 'ADMIN', organizationId: other.id })
      .expect(201);
    otherAdmin = await login(app, otherEmail);
  });

  afterAll(async () => {
    await app.close();
  });

  it('every Grabbit staff member sees a Grabbit ticket they are not part of, in All tickets and by id', async () => {
    const ticket = (
      await api(app, managerG)
        .post('/tickets', { title: 'Shared visibility check', description: 'For everyone at Grabbit', type: 'GENERAL' })
        .expect(201)
    ).body as { id: string };

    for (const session of [staffG, staffG2]) {
      await api(app, session).get(`/tickets/${ticket.id}`).expect(200);
      expect(await ids(session, '/tickets?view=all&pageSize=100')).toContain(ticket.id);
    }
    const me = (await api(app, staffG2).get('/settings/ticket-visibility/me').expect(200)).body as {
      canSeeAllTickets: boolean;
    };
    expect(me.canSeeAllTickets).toBe(true);
  });

  it('seeing is not acting: a staff member who does not own the ticket cannot work on it', async () => {
    const ticket = (
      await api(app, managerG)
        .post('/tickets', { title: 'Owner only', description: 'Only the owner acts', type: 'GENERAL' })
        .expect(201)
    ).body as { id: string };
    await api(app, staffG2).post(`/tickets/${ticket.id}/start`).expect(403);
  });

  it('other companies, 24buy7 staff and the Grabbit refiller still cannot see it', async () => {
    const ticket = (
      await api(app, staffG)
        .post('/tickets', { title: 'Grabbit only', description: 'Not for outsiders', type: 'GENERAL' })
        .expect(201)
    ).body as { id: string };

    await api(app, otherAdmin).get(`/tickets/${ticket.id}`).expect(404);
    expect(await ids(otherAdmin, '/tickets?view=all&pageSize=100')).not.toContain(ticket.id);
    await api(app, staff24).get(`/tickets/${ticket.id}`).expect(404);
    await api(app, refillerG).get(`/tickets/${ticket.id}`).expect(404);
  });
});
