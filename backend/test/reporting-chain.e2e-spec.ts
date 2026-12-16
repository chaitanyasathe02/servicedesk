import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { api, createTestApp, login, Session, TEST_PASSWORD } from './helpers';

interface UserBody {
  id: string;
  reportsTo: { id: string; fullName: string } | null;
}
interface TicketBody {
  id: string;
  owner: { id: string };
  pendingTransfer: { id: string; isEscalation: boolean } | null;
  escalateTo: { id: string; fullName: string } | null;
}
interface OrgPage {
  items: Array<{ id: string; name: string; isParent: boolean }>;
}

// Escalation goes only to the person you report to; only a Super Admin sets who that is.
describe('Reporting chain', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: Session;
  let director: Session;
  let managerG: Session;
  let staffG: Session;
  let ravi: Session;
  let parentId: string;
  let grabbitId: string;
  let otherOrgId: string;
  let run = 0;

  const newUser = async (role: string, organizationId: string, extra: Record<string, unknown> = {}) => {
    run += 1;
    const email = `chain.${run}@example.com`;
    const body = (
      await api(app, admin)
        .post('/users', { email, password: TEST_PASSWORD, fullName: "Chain Person", role, organizationId, ...extra })
        .expect(201)
    ).body as UserBody;
    return { id: body.id, session: await login(app, email) };
  };
  const setBoss = (userId: string, reportsToId: string | null, as: Session = admin) =>
    api(app, as).patch(`/users/${userId}`, { reportsToId });
  const create = async (session: Session): Promise<TicketBody> =>
    (await api(app, session).post('/tickets', { title: 'Jam', description: 'Stuck', type: 'GENERAL' }).expect(201))
      .body as TicketBody;
  const escalate = (session: Session, ticketId: string, toUserId: string) =>
    api(app, session).post(`/tickets/${ticketId}/transfers`, { toUserId, isEscalation: true });

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    ravi = await login(app, 'ravi.refiller@example.com');
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as OrgPage;
    parentId = orgs.items.find((o) => o.isParent)!.id;
    grabbitId = orgs.items.find((o) => o.name === 'Grabbit Demo')!.id;
    otherOrgId = orgs.items.find((o) => !o.isParent && o.name !== 'Grabbit Demo')!.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('who can set it', () => {
    it('the Super Admin sets and clears it, and the user API shows it', async () => {
      const staff = await newUser('STAFF', parentId);
      const res = await setBoss(staff.id, admin.userId).expect(200);
      expect((res.body as UserBody).reportsTo?.id).toBe(admin.userId);
      const listed = (await api(app, admin).get(`/users/${staff.id}`).expect(200)).body as UserBody;
      expect(listed.reportsTo?.id).toBe(admin.userId);
      expect(((await setBoss(staff.id, null).expect(200)).body as UserBody).reportsTo).toBeNull();
    });

    it('can be set when creating a user', async () => {
      const staff = await newUser('STAFF', parentId, { reportsToId: admin.userId });
      const row = (await api(app, admin).get(`/users/${staff.id}`).expect(200)).body as UserBody;
      expect(row.reportsTo?.id).toBe(admin.userId);
    });

    it('the Director and a client admin get 403', async () => {
      const staff = await newUser('STAFF', grabbitId);
      await setBoss(staff.id, managerG.userId, director).expect(403);
      await setBoss(staff.id, managerG.userId, managerG).expect(403);
      await api(app, managerG)
        .post('/users', { email: 'chain.g@example.com', password: TEST_PASSWORD, fullName: 'Gx', role: 'STAFF', reportsToId: managerG.userId })
        .expect(403);
    });
  });

  describe('validation', () => {
    it('refuses another company, a refiller, an inactive person, oneself and unknown ids', async () => {
      const staffG2 = await newUser('STAFF', grabbitId);
      const staff24 = await newUser('STAFF', parentId);
      const otherAdmin = (
        await dataSource.query<Array<{ id: string }>>("SELECT id FROM users WHERE email = 'admin@snackbay.test'")
      )[0].id;
      expect(otherOrgId).toBeDefined();
      await setBoss(staffG2.id, otherAdmin).expect(400);
      await setBoss(staffG2.id, admin.userId).expect(400);
      await setBoss(staff24.id, managerG.userId).expect(400);
      await setBoss(staff24.id, ravi.userId).expect(400);
      await setBoss(staff24.id, staff24.id).expect(400);
      await setBoss(staff24.id, '8d1b9a3e-2f55-4b0a-9a7e-3c1f4b2d6a10').expect(404);
      await setBoss(staff24.id, 'nope').expect(400);
      const gone = await newUser('STAFF', parentId);
      await api(app, admin).patch(`/users/${gone.id}`, { isActive: false }).expect(200);
      await setBoss(staff24.id, gone.id).expect(400);
    });

    it('a 24buy7 user may report to the Director; a refiller and the Director may not report to anyone', async () => {
      const staff24 = await newUser('STAFF', parentId);
      await setBoss(staff24.id, director.userId).expect(200);
      await setBoss(ravi.userId, admin.userId).expect(400);
      const res = await api(app, admin)
        .post('/users', { email: 'chain.r@example.com', password: TEST_PASSWORD, fullName: 'Rx', role: 'REFILLER', organizationId: parentId, reportsToId: admin.userId });
      expect(res.status).toBe(400);
    });

    it('refuses a loop in the chain', async () => {
      const a = await newUser('STAFF', parentId);
      const b = await newUser('STAFF', parentId);
      const c = await newUser('STAFF', parentId);
      await setBoss(a.id, b.id).expect(200);
      await setBoss(b.id, c.id).expect(200);
      await setBoss(c.id, a.id).expect(400);
      await setBoss(b.id, a.id).expect(400);
    });
  });

  describe('escalation', () => {
    it('goes to your own manager, who accepts and can escalate further', async () => {
      const top = await newUser('MANAGER', parentId, { reportsToId: director.userId });
      const middle = await newUser('MANAGER', parentId, { reportsToId: top.id });
      const staff = await newUser('STAFF', parentId, { reportsToId: middle.id });

      const ticket = await create(staff.session);
      const detail = (await api(app, staff.session).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
      expect(detail.escalateTo?.id).toBe(middle.id);

      const sent = (await escalate(staff.session, ticket.id, middle.id).expect(201)).body as TicketBody;
      expect(sent.pendingTransfer?.isEscalation).toBe(true);
      await api(app, middle.session)
        .post(`/tickets/${ticket.id}/transfers/${sent.pendingTransfer?.id}/accept`)
        .expect(200);

      const next = (await api(app, middle.session).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
      expect(next.escalateTo?.id).toBe(top.id);
      const again = (await api(app, middle.session).post(`/tickets/${ticket.id}/transfers`, { toUserId: top.id, isEscalation: true, note: 'Needs you' }).expect(201)).body as TicketBody;
      expect(again.pendingTransfer?.isEscalation).toBe(true);
    });

    it('anyone else, including the Director who is not your manager, is 400', async () => {
      const middle = await newUser('MANAGER', parentId);
      const staff = await newUser('STAFF', parentId, { reportsToId: middle.id });
      const ticket = await create(staff.session);
      const wrongPerson = await escalate(staff.session, ticket.id, admin.userId).expect(400);
      expect((wrongPerson.body as { message: string }).message).toBe('An escalation can only go to the person you report to');
      await escalate(staff.session, ticket.id, director.userId).expect(400);
    });

    it('no manager means no escalation', async () => {
      const staff = await newUser('STAFF', parentId);
      const ticket = await create(staff.session);
      const res = await escalate(staff.session, ticket.id, admin.userId).expect(400);
      expect((res.body as { message: string }).message).toContain('no one to escalate to');
      const detail = (await api(app, staff.session).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
      expect(detail.escalateTo).toBeNull();
      const candidates = (await api(app, staff.session).get(`/tickets/${ticket.id}/transfer-candidates?isEscalation=true`).expect(200))
        .body as { items: unknown[] };
      expect(candidates.items).toEqual([]);
    });

    it('the candidate list for an escalation holds only the manager', async () => {
      await setBoss(staffG.userId, managerG.userId).expect(200);
      const ticket = await create(staffG);
      const items = ((await api(app, staffG).get(`/tickets/${ticket.id}/transfer-candidates?isEscalation=true`).expect(200)).body as {
        items: Array<{ id: string }>;
      }).items;
      expect(items.map((i) => i.id)).toEqual([managerG.userId]);
    });
  });

  describe('moving or changing role clears the links', () => {
    it('an organization move clears the mover and the people reporting to them', async () => {
      const boss = await newUser('MANAGER', parentId);
      const staff = await newUser('STAFF', parentId, { reportsToId: boss.id });
      const grand = await newUser('STAFF', parentId);
      await setBoss(boss.id, admin.userId).expect(200);
      await setBoss(grand.id, admin.userId).expect(200);
      await api(app, admin).patch(`/users/${boss.id}`, { organizationId: otherOrgId }).expect(200);
      const get = async (id: string) => ((await api(app, admin).get(`/users/${id}`).expect(200)).body as UserBody).reportsTo;
      expect(await get(boss.id)).toBeNull();
      expect(await get(staff.id)).toBeNull();
      expect((await get(grand.id))?.id).toBe(admin.userId);
    });

    it('becoming a refiller clears the links on both sides', async () => {
      const boss = await newUser('MANAGER', parentId, { reportsToId: admin.userId });
      const staff = await newUser('STAFF', parentId, { reportsToId: boss.id });
      await api(app, admin).patch(`/users/${boss.id}`, { role: 'REFILLER' }).expect(200);
      const get = async (id: string) => ((await api(app, admin).get(`/users/${id}`).expect(200)).body as UserBody).reportsTo;
      expect(await get(boss.id)).toBeNull();
      expect(await get(staff.id)).toBeNull();
    });
  });
  describe('hierarchy endpoints', () => {
    interface Node {
      id: string;
      email: string;
      role: string;
      reportsTo: { id: string } | null;
    }
    const put = (userId: string, reportsToId: string | null, as: Session = admin) =>
      api(app, as).put(`/users/${userId}/reports-to`, { reportsToId });

    it('only the Super Admin can read or change the hierarchy', async () => {
      const staff = await newUser('STAFF', parentId);
      const staffG2 = await newUser('STAFF', grabbitId);
      for (const who of [director, managerG, staff.session, staffG2.session]) {
        await api(app, who).get('/users/hierarchy').expect(403);
        await put(staff.id, admin.userId, who).expect(403);
      }
    });

    it('lists non-refillers of the organization, the Director included, 24buy7 by default', async () => {
      const items = ((await api(app, admin).get('/users/hierarchy').expect(200)).body as { items: Node[] }).items;
      const emails = items.map((n) => n.email);
      expect(emails).toContain('director@24buy7.test');
      expect(emails).toContain('admin@24buy7.test');
      expect(emails).not.toContain('ravi.refiller@example.com');
      expect(emails).not.toContain('manager@grabbit.test');
      const grabbit = ((await api(app, admin).get(`/users/hierarchy?organizationId=${grabbitId}`).expect(200)).body as { items: Node[] }).items;
      expect(grabbit.map((n) => n.email)).toContain('manager@grabbit.test');
      await api(app, admin).get('/users/hierarchy?organizationId=nope').expect(400);
    });

    it('the Super Admin can set another Super Admin and themself to report to the Director', async () => {
      const created = (
        await api(app, director)
          .post('/users', { email: 'chain.sa@example.com', password: TEST_PASSWORD, fullName: 'Second Admin', role: 'ADMIN', organizationId: parentId })
          .expect(201)
      ).body as UserBody;
      const other = { id: created.id };
      expect(((await put(other.id, director.userId).expect(200)).body as UserBody).reportsTo?.id).toBe(director.userId);
      expect(((await put(admin.userId, director.userId).expect(200)).body as UserBody).reportsTo?.id).toBe(director.userId);
      const items = ((await api(app, admin).get('/users/hierarchy').expect(200)).body as { items: Node[] }).items;
      expect(items.find((n) => n.id === admin.userId)?.reportsTo?.id).toBe(director.userId);
      expect(((await put(other.id, null).expect(200)).body as UserBody).reportsTo).toBeNull();
    });

    it('the Director cannot be given a reports-to, and refillers cannot either', async () => {
      await put(director.userId, admin.userId).expect(400);
      await put(ravi.userId, admin.userId).expect(400);
    });

    it('refuses loops and other companies', async () => {
      const a = await newUser('STAFF', parentId);
      const b = await newUser('STAFF', parentId);
      await put(a.id, b.id).expect(200);
      await put(b.id, a.id).expect(400);
      await put(a.id, a.id).expect(400);
      await put(a.id, managerG.userId).expect(400);
      const g = await newUser('STAFF', grabbitId);
      await put(g.id, admin.userId).expect(400);
    });

    it('auth/me shows who you report to', async () => {
      const boss = await newUser('MANAGER', parentId);
      const staff = await newUser('STAFF', parentId, { reportsToId: boss.id });
      const me = (await api(app, staff.session).get('/auth/me').expect(200)).body as UserBody;
      expect(me.reportsTo?.id).toBe(boss.id);
    });
  });
});
