import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { api, createTestApp, login, Session } from './helpers';

interface TicketBody {
  id: string;
  owner: { id: string };
  status: string;
  pendingTransfer: { id: string; toUser: unknown; toTeam: string | null } | null;
  events: Array<{ type: string; details: Record<string, unknown> | null }>;
  allowedActions: string[];
}
interface ListBody {
  items: Array<{ id: string }>;
}

describe('Customer Support routing', () => {
  let app: INestApplication;
  let admin: Session;
  let manager: Session;
  let staff24: Session;
  let support: Session;
  let support2: Session;
  let refiller: Session;
  let refillerGrabbit: Session;
  let staffGrabbit: Session;
  let snackbayAdmin: Session;
  let parentOrgId: string;

  const create = async (session: Session): Promise<TicketBody> =>
    (await api(app, session).post('/tickets', { title: 'Machine stuck', description: 'Spiral jammed', type: 'GENERAL' }).expect(201))
      .body as TicketBody;
  const incomingIds = async (session: Session): Promise<string[]> =>
    ((await api(app, session).get('/tickets?view=incoming').expect(200)).body as ListBody).items.map((t) => t.id);
  const setSupport = (by: Session, userId: string, isCustomerSupport: boolean) =>
    api(app, by).patch(`/users/${userId}`, { isCustomerSupport });

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@24buy7.test');
    manager = await login(app, 'manager@grabbit.test');
    staff24 = await login(app, 'staff@24buy7.test');
    support = await login(app, 'support@24buy7.test');
    refiller = await login(app, 'ravi.refiller@example.com');
    refillerGrabbit = await login(app, 'ravi.refiller+1@example.com');
    staffGrabbit = await login(app, 'staff@grabbit.test');
    snackbayAdmin = await login(app, 'admin@snackbay.test');
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as {
      items: Array<{ id: string; isParent: boolean }>;
    };
    parentOrgId = (orgs.items.find((o) => o.isParent) as { id: string }).id;
    const created = await api(app, admin)
      .post('/users', {
        email: 'support2@24buy7.test',
        password: 'TestPassw0rd!',
        fullName: 'Second Support',
        role: 'STAFF',
        organizationId: parentOrgId,
        isCustomerSupport: true,
      })
      .expect(201);
    expect((created.body as { isCustomerSupport: boolean }).isCustomerSupport).toBe(true);
    support2 = await login(app, 'support2@24buy7.test');
  });

  afterAll(async () => {
    await app.close();
  });

  it('routes a 24buy7 refiller ticket to the team and shows it only to Customer Support', async () => {
    const ticket = await create(refiller);
    expect(ticket.owner.id).toBe(refiller.userId);
    expect(ticket.pendingTransfer?.toTeam).toBe('CUSTOMER_SUPPORT');
    expect(ticket.pendingTransfer?.toUser).toBeNull();
    expect(ticket.allowedActions).toEqual(['comment']);
    const requested = ticket.events.find((e) => e.type === 'TRANSFER_REQUESTED');
    expect(requested?.details).toMatchObject({ automatic: true, toTeam: 'CUSTOMER_SUPPORT' });

    expect(await incomingIds(support)).toContain(ticket.id);
    expect(await incomingIds(admin)).toContain(ticket.id);
    expect(await incomingIds(staff24)).not.toContain(ticket.id);
    expect(((await api(app, support).get('/tickets/incoming/count').expect(200)).body as { count: number }).count).toBeGreaterThan(0);
    expect(((await api(app, staff24).get('/tickets/incoming/count').expect(200)).body as { count: number }).count).toBe(0);
    await api(app, support).get(`/tickets/${ticket.id}`).expect(200);
    await api(app, staff24).get(`/tickets/${ticket.id}`).expect(404);
  });

  describe('organization management routing (non-parent refillers)', () => {
    it('a Grabbit refiller ticket goes to Grabbit management only', async () => {
      const ticket = await create(refillerGrabbit);
      expect(ticket.pendingTransfer?.toTeam).toBe('ORG_MANAGEMENT');
      expect(ticket.allowedActions).toEqual(['comment']);
      const requested = ticket.events.find((e) => e.type === 'TRANSFER_REQUESTED');
      expect(requested?.details).toMatchObject({
        automatic: true,
        toTeam: 'ORG_MANAGEMENT',
        toTeamName: 'Grabbit Demo management',
      });

      expect(await incomingIds(manager)).toContain(ticket.id);
      await api(app, manager).get(`/tickets/${ticket.id}`).expect(200);
      expect(await incomingIds(admin)).toContain(ticket.id);
      for (const other of [staffGrabbit, support, staff24, snackbayAdmin]) {
        expect(await incomingIds(other)).not.toContain(ticket.id);
      }
      for (const other of [support, staff24, snackbayAdmin]) {
        await api(app, other).get(`/tickets/${ticket.id}`).expect(404);
      }
      // Grabbit staff can see their company's ticket (decided 2026-12-14) but it is not in their Incoming.
      await api(app, staffGrabbit).get(`/tickets/${ticket.id}`).expect(200);
      expect(((await api(app, manager).get('/tickets/incoming/count').expect(200)).body as { count: number }).count).toBeGreaterThan(0);
      expect(((await api(app, staffGrabbit).get('/tickets/incoming/count').expect(200)).body as { count: number }).count).toBe(0);
    });

    it('the manager accepts and becomes owner; reject and withdraw are refused', async () => {
      const ticket = await create(refillerGrabbit);
      const base = `/tickets/${ticket.id}/transfers/${ticket.pendingTransfer?.id}`;
      await api(app, manager).post(`${base}/reject`, { reason: 'nope' }).expect(403);
      await api(app, manager).post(`${base}/withdraw`).expect(403);
      // Grabbit staff can see it but only Grabbit admins and managers can pick it up.
      await api(app, staffGrabbit).post(`${base}/accept`).expect(403);
      await api(app, snackbayAdmin).post(`${base}/accept`).expect(404);
      await api(app, manager).post(`${base}/accept`).expect(200);
      const detail = (await api(app, manager).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
      expect(detail.owner.id).toBe(manager.userId);
      expect(detail.pendingTransfer).toBeNull();
      expect(detail.allowedActions).toContain('start');
    });
  });

  it('the Super Admin can accept a team ticket from any queue, then transfer it', async () => {
    for (const raiser of [refiller, refillerGrabbit]) {
      const ticket = await create(raiser);
      expect(ticket.pendingTransfer?.toTeam).toBeTruthy();
      const asAdmin = (await api(app, admin).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
      expect(asAdmin.allowedActions).toContain('accept');
      await api(app, admin).post(`/tickets/${ticket.id}/transfers/${ticket.pendingTransfer?.id}/accept`).expect(200);
      const owned = (await api(app, admin).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
      expect(owned.owner.id).toBe(admin.userId);
      expect(owned.allowedActions).toContain('transfer');
      await api(app, admin)
        .post(`/tickets/${ticket.id}/transfers`, { toUserId: support.userId, note: 'Please handle' })
        .expect(201);
    }
  });

  it('the refiller may only comment while it waits; the backend refuses everything else', async () => {
    const ticket = await create(refiller);
    const as = api(app, refiller);
    await as.post(`/tickets/${ticket.id}/start`).expect(403);
    await as.post(`/tickets/${ticket.id}/wait`, { reason: 'PART' }).expect(403);
    await as.post(`/tickets/${ticket.id}/resolve`, { outcome: 'done' }).expect(403);
    await as.post(`/tickets/${ticket.id}/transfers`, { toUserId: staff24.userId, note: 'x' }).expect(403);
    await as.post(`/tickets/${ticket.id}/transfers/${ticket.pendingTransfer?.id}/withdraw`).expect(403);
    await as.post(`/tickets/${ticket.id}/comments`, { body: 'Please hurry' }).expect(201);
  });

  it('refuses to reject the team transfer', async () => {
    const ticket = await create(refiller);
    await api(app, support)
      .post(`/tickets/${ticket.id}/transfers/${ticket.pendingTransfer?.id}/reject`, { reason: 'not mine' })
      .expect(403);
    const after = (await api(app, support).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
    expect(after.pendingTransfer).not.toBeNull();
  });

  it('refuses accept by a non-Customer-Support user', async () => {
    const ticket = await create(refiller);
    await api(app, staff24).post(`/tickets/${ticket.id}/transfers/${ticket.pendingTransfer?.id}/accept`).expect(404);
  });

  it('two simultaneous accepts: exactly one wins, the other gets 409, and the winner owns the ticket', async () => {
    const ticket = await create(refiller);
    const path = `/tickets/${ticket.id}/transfers/${ticket.pendingTransfer?.id}/accept`;
    const [a, b] = await Promise.all([api(app, support).post(path), api(app, support2).post(path)]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBeGreaterThanOrEqual(200);
    expect(statuses[0]).toBeLessThan(300);
    expect(statuses[1]).toBe(409);
    const winner = a.status < 300 ? support : support2;
    const detail = (await api(app, winner).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
    expect(detail.owner.id).toBe(winner.userId);
    expect(detail.pendingTransfer).toBeNull();
    expect(detail.allowedActions).toContain('start');
    const loser = a.status < 300 ? support2 : support;
    await api(app, loser).get(`/tickets/${ticket.id}`).expect(404);
    expect(await incomingIds(loser)).not.toContain(ticket.id);
  });

  describe('setting the Customer Support duty', () => {
    it('is refused for a non-Super-Admin actor', async () => {
      await setSupport(manager, (await login(app, 'staff@grabbit.test')).userId, true).expect(403);
      await setSupport(manager, manager.userId, true).expect(403);
    });

    it('is refused for a target outside 24buy7, a refiller, or the Director', async () => {
      await setSupport(admin, (await login(app, 'staff@grabbit.test')).userId, true).expect(403);
      await setSupport(admin, refiller.userId, true).expect(403);
      const director = await login(app, 'director@24buy7.test');
      await setSupport(admin, director.userId, true).expect(403);
    });

    it('is allowed for the Super Admin on 24buy7 staff, and can be cleared', async () => {
      const res = await setSupport(admin, staff24.userId, true).expect(200);
      expect((res.body as { isCustomerSupport: boolean }).isCustomerSupport).toBe(true);
      const cleared = await setSupport(admin, staff24.userId, false).expect(200);
      expect((cleared.body as { isCustomerSupport: boolean }).isCustomerSupport).toBe(false);
    });

    it('is refused on create for a refiller or for a non-Super-Admin creator', async () => {
      await api(app, admin)
        .post('/users', { email: 'r2@24buy7.test', password: 'TestPassw0rd!', fullName: 'Rtwo', role: 'REFILLER', organizationId: parentOrgId, isCustomerSupport: true })
        .expect(403);
      await api(app, manager)
        .post('/users', { email: 'g2@grabbit.test', password: 'TestPassw0rd!', fullName: 'Gtwo', role: 'STAFF', isCustomerSupport: true })
        .expect(403);
    });
  });

  it('keeps the database CHECK: a pending transfer needs exactly one target', async () => {
    const dataSource = app.get(DataSource);
    const ticket = await create(refiller);
    await expect(
      dataSource.query('UPDATE ticket_transfers SET to_team = NULL WHERE ticket_id = ? AND status = ?', [ticket.id, 'PENDING']),
    ).rejects.toThrow();
  });
});
