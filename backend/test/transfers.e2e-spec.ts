import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { api, createTestApp, login, Session } from './helpers';

interface PendingBody {
  id: string;
  fromUser: { id: string; role: string };
  toUser: { id: string; role: string };
  isEscalation: boolean;
  note: string | null;
}
interface TicketBody {
  id: string;
  status: string;
  owner: { id: string };
  pendingTransfer: PendingBody | null;
  transfers: Array<{ id: string; status: string; fromUser: { role: string } }>;
  events: Array<{ type: string; details: Record<string, unknown> | null }>;
  allowedActions: string[];
}
interface Page<T> {
  items: T[];
  total: number;
}
interface Candidate {
  id: string;
  email: string;
  role: string;
}

describe('Tickets: transfers and escalation', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: Session;
  let director: Session;
  let staff24: Session;
  let staff24b: Session;
  let manager24: Session;
  let staffG: Session;
  let managerG: Session;
  let ravi: Session;
  let parentOrgId: string;
  let inactiveId: string;
  let otherOrgAdminId: string;

  const create = async (session: Session): Promise<TicketBody> =>
    (await api(app, session).post('/tickets', { title: 'Coin jam', description: 'Eats coins', type: 'GENERAL' }).expect(201))
      .body as TicketBody;
  const send = (session: Session, ticketId: string, body: object) =>
    api(app, session).post(`/tickets/${ticketId}/transfers`, body);
  const sendOk = async (session: Session, ticketId: string, to: Session, extra: object = {}): Promise<TicketBody> =>
    (await send(session, ticketId, { toUserId: to.userId, ...extra }).expect(201)).body as TicketBody;
  const detail = async (session: Session, ticketId: string): Promise<TicketBody> =>
    (await api(app, session).get(`/tickets/${ticketId}`).expect(200)).body as TicketBody;
  const act = (session: Session, ticketId: string, transferId: string, action: string, body?: object) =>
    api(app, session).post(`/tickets/${ticketId}/transfers/${transferId}/${action}`, body);
  const ids = async (session: Session, path: string): Promise<string[]> =>
    ((await api(app, session).get(path).expect(200)).body as Page<{ id: string }>).items.map((t) => t.id);
  const createUser = async (email: string, role: string, organizationId: string) =>
    (await api(app, admin)
      .post('/users', { email, password: 'TestPassw0rd!', fullName: email.split('@')[0].replace(/[^a-z]/gi, ''), role, organizationId })
      .expect(201)).body as { id: string };

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    staff24 = await login(app, 'staff@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    ravi = await login(app, 'ravi.refiller@example.com');
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as Page<{
      id: string;
      isParent: boolean;
    }>;
    parentOrgId = (orgs.items.find((o) => o.isParent) as { id: string }).id;
    await createUser('staffb@24buy7.test', 'STAFF', parentOrgId);
    await createUser('manager24@24buy7.test', 'MANAGER', parentOrgId);
    staff24b = await login(app, 'staffb@24buy7.test');
    manager24 = await login(app, 'manager24@24buy7.test');
    const setBoss = (user: Session, boss: Session) =>
      api(app, admin).patch(`/users/${user.userId}`, { reportingPersonIds: [boss.userId] }).expect(200);
    await setBoss(staff24, manager24);
    await setBoss(manager24, director);
    await setBoss(staffG, managerG);
    inactiveId = (await createUser('gone@24buy7.test', 'STAFF', parentOrgId)).id;
    await api(app, admin).patch(`/users/${inactiveId}`, { isActive: false }).expect(200);
    otherOrgAdminId = (
      await dataSource.query<Array<{ id: string }>>("SELECT id FROM users WHERE email = 'admin@snackbay.test'")
    )[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('happy path', () => {
    it('request, pending view, blocked resolve, accept', async () => {
      const ticket = await create(staff24);
      const sent = await sendOk(staff24, ticket.id, admin, { note: '  please look  ' });
      expect(sent.owner.id).toBe(staff24.userId);
      expect(sent.status).toBe('OPEN');
      expect(sent.pendingTransfer?.note).toBe('please look');
      expect(sent.pendingTransfer?.toUser.id).toBe(admin.userId);
      expect(sent.allowedActions).toEqual(['start', 'withdraw', 'comment']);

      expect(await ids(admin, '/tickets?view=incoming')).toContain(ticket.id);
      expect(((await api(app, admin).get('/tickets/incoming/count').expect(200)).body as { count: number }).count).toBe(1);
      const received = await detail(admin, ticket.id);
      expect(received.allowedActions).toEqual(['accept', 'reject', 'comment']);
      const listed = ((await api(app, admin).get('/tickets?view=incoming').expect(200)).body as Page<TicketBody>).items;
      expect(listed.find((t) => t.id === ticket.id)?.pendingTransfer?.id).toBe(sent.pendingTransfer?.id);

      await api(app, staff24).post(`/tickets/${ticket.id}/resolve`, { outcome: 'done' }).expect(409);
      await api(app, staff24).post(`/tickets/${ticket.id}/start`).expect(200);

      const transferId = sent.pendingTransfer?.id as string;
      const accepted = (await act(admin, ticket.id, transferId, 'accept').expect(200)).body as TicketBody;
      expect(accepted.owner.id).toBe(admin.userId);
      expect(accepted.status).toBe('OPEN');
      expect(accepted.pendingTransfer).toBeNull();
      expect(accepted.events.map((e) => e.type)).toEqual([
        'CREATED',
        'TRANSFER_REQUESTED',
        'STARTED',
        'TRANSFER_ACCEPTED',
      ]);
      expect(accepted.events[1].details).toMatchObject({ transferId, toUserId: admin.userId, isEscalation: false });
      expect(await ids(admin, '/tickets?view=incoming')).not.toContain(ticket.id);
    });

    it('reject needs a reason and leaves the owner unchanged', async () => {
      const ticket = await create(staff24);
      const transferId = (await sendOk(staff24, ticket.id, staff24b)).pendingTransfer?.id as string;
      await act(staff24b, ticket.id, transferId, 'reject', {}).expect(400);
      await act(staff24b, ticket.id, transferId, 'reject', { reason: '   ' }).expect(400);
      const after = (await act(staff24b, ticket.id, transferId, 'reject', { reason: 'Not mine' }).expect(200))
        .body as TicketBody;
      expect(after.owner.id).toBe(staff24.userId);
      expect(after.pendingTransfer).toBeNull();
      expect(after.transfers[0].status).toBe('REJECTED');
      expect(after.events.at(-1)).toMatchObject({ type: 'TRANSFER_REJECTED', details: { reason: 'Not mine' } });
      expect((await detail(staff24, ticket.id)).allowedActions).toContain('transfer');
      await act(staff24b, ticket.id, transferId, 'reject', { reason: 'again' }).expect(409);
    });

    it('the sender withdraws; others cannot', async () => {
      const ticket = await create(staff24);
      const transferId = (await sendOk(staff24, ticket.id, staff24b)).pendingTransfer?.id as string;
      await act(staff24b, ticket.id, transferId, 'withdraw').expect(403);
      await act(admin, ticket.id, transferId, 'withdraw').expect(403);
      await act(staff24, ticket.id, transferId, 'accept').expect(403);
      const after = (await act(staff24, ticket.id, transferId, 'withdraw').expect(200)).body as TicketBody;
      expect(after.transfers[0].status).toBe('WITHDRAWN');
      expect(after.events.at(-1)?.type).toBe('TRANSFER_WITHDRAWN');
      await act(staff24b, ticket.id, transferId, 'accept').expect(409);
    });

    it('unknown transfer id is 404', async () => {
      const ticket = await create(staff24);
      await act(staff24, ticket.id, '8d1b9a3e-2f55-4b0a-9a7e-3c1f4b2d6a10', 'withdraw').expect(404);
    });
  });

  describe('pass-on rule', () => {
    it('the receiver cannot transfer before accepting; afterwards a note is required', async () => {
      const ticket = await create(staff24);
      const transferId = (await sendOk(staff24, ticket.id, staff24b)).pendingTransfer?.id as string;
      await send(staff24b, ticket.id, { toUserId: admin.userId, note: 'x' }).expect(403);
      await act(staff24b, ticket.id, transferId, 'accept').expect(200);
      await send(staff24b, ticket.id, { toUserId: admin.userId }).expect(400);
      await send(staff24b, ticket.id, { toUserId: admin.userId, note: '   ' }).expect(400);
      await send(staff24b, ticket.id, { toUserId: admin.userId, note: 'Needs approval' }).expect(201);
    });

    it('the original creator may pass it on again after a rejection without a note', async () => {
      const ticket = await create(staff24);
      const transferId = (await sendOk(staff24, ticket.id, staff24b)).pendingTransfer?.id as string;
      await act(staff24b, ticket.id, transferId, 'reject', { reason: 'no' }).expect(200);
      await sendOk(staff24, ticket.id, admin);
    });
  });

  describe('concurrency and pending rules', () => {
    it('a second transfer while one is pending is 409', async () => {
      const ticket = await create(staff24);
      await sendOk(staff24, ticket.id, staff24b);
      const res = await send(staff24, ticket.id, { toUserId: admin.userId }).expect(409);
      expect((res.body as { message: string }).message).toBe('A transfer is already pending');
    });

    it('two parallel requests: one 201, one 409', async () => {
      const ticket = await create(staff24);
      const results = await Promise.all([
        send(staff24, ticket.id, { toUserId: staff24b.userId }),
        send(staff24, ticket.id, { toUserId: admin.userId }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it('accept and withdraw in parallel: exactly one succeeds, the other is 409', async () => {
      const ticket = await create(staff24);
      const transferId = (await sendOk(staff24, ticket.id, staff24b)).pendingTransfer?.id as string;
      const results = await Promise.all([
        act(staff24b, ticket.id, transferId, 'accept'),
        act(staff24, ticket.id, transferId, 'withdraw'),
      ]);
      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      expect(statuses.filter((s) => s === 409)).toHaveLength(1);
    });

    it('the database refuses a second PENDING row for the same ticket', async () => {
      const ticket = await create(staff24);
      await sendOk(staff24, ticket.id, staff24b);
      await expect(
        dataSource.query(
          "INSERT INTO ticket_transfers (id, ticket_id, from_user_id, to_user_id, status) VALUES (UUID(), ?, ?, ?, 'PENDING')",
          [ticket.id, staff24.userId, admin.userId],
        ),
      ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
    });

    it('a resolved ticket cannot be transferred', async () => {
      const ticket = await create(staff24);
      await api(app, staff24).post(`/tickets/${ticket.id}/resolve`, { outcome: 'ok' }).expect(200);
      await send(staff24, ticket.id, { toUserId: staff24b.userId }).expect(409);
    });
  });

  describe('who can receive', () => {
    it('Grabbit staff can send to 24buy7 staff, who then sees only that ticket', async () => {
      const ticket = await create(staffG);
      const other = await create(staffG);
      await sendOk(staffG, ticket.id, staff24b);
      const incoming = await ids(staff24b, '/tickets?view=incoming');
      expect(incoming).toContain(ticket.id);
      expect(incoming).not.toContain(other.id);
      await api(app, staff24b).get(`/tickets/${ticket.id}`).expect(200);
      await api(app, staff24b).get(`/tickets/${other.id}`).expect(404);
    });

    it('24buy7 staff cannot send a 24buy7 ticket to Grabbit staff', async () => {
      const ticket = await create(staff24);
      await send(staff24, ticket.id, { toUserId: staffG.userId }).expect(400);
      await send(staff24, ticket.id, { toUserId: otherOrgAdminId }).expect(400);
    });

    it('refiller, inactive, self and unknown targets are 400', async () => {
      const ticket = await create(staff24);
      await send(staff24, ticket.id, { toUserId: ravi.userId }).expect(400);
      await send(staff24, ticket.id, { toUserId: inactiveId }).expect(400);
      await send(staff24, ticket.id, { toUserId: staff24.userId }).expect(400);
      await send(staff24, ticket.id, { toUserId: '8d1b9a3e-2f55-4b0a-9a7e-3c1f4b2d6a10' }).expect(400);
      await send(staff24, ticket.id, { toUserId: 'nope' }).expect(400);
    });

    it('the Director only receives through an escalation, and can accept it', async () => {
      const ticket = await create(manager24);
      await send(manager24, ticket.id, { toUserId: director.userId }).expect(400);
      const sent = await sendOk(manager24, ticket.id, director, { isEscalation: true });
      expect(sent.pendingTransfer?.isEscalation).toBe(true);
      const accepted = (await act(director, ticket.id, sent.pendingTransfer?.id as string, 'accept').expect(200))
        .body as TicketBody;
      expect(accepted.owner.id).toBe(director.userId);
    });

    it('a transfer sent by the Director is marked with his role', async () => {
      const ticket = await create(manager24);
      const toDirector = await sendOk(manager24, ticket.id, director, { isEscalation: true });
      await act(director, ticket.id, toDirector.pendingTransfer?.id as string, 'accept').expect(200);
      const passed = await sendOk(director, ticket.id, admin, { note: 'Handle this' });
      expect(passed.pendingTransfer?.fromUser.role).toBe('DIRECTOR');
      expect(passed.transfers.at(-1)?.fromUser.role).toBe('DIRECTOR');
      await act(admin, ticket.id, passed.pendingTransfer?.id as string, 'reject', { reason: 'busy' }).expect(200);
    });
  });

  describe('escalation', () => {
    it('to anyone but your manager is 400, to your manager is 201', async () => {
      const ticket = await create(staff24);
      const error = await send(staff24, ticket.id, { toUserId: staff24b.userId, isEscalation: true }).expect(400);
      expect((error.body as { message: string }).message).toBe('An escalation can only go to one of your reporting persons');
      await send(staff24, ticket.id, { toUserId: director.userId, isEscalation: true }).expect(400);
      await sendOk(staff24, ticket.id, manager24, { isEscalation: true });
    });

    it('a client staff member escalates to their manager', async () => {
      const ticket = await create(staffG);
      await send(staffG, ticket.id, { toUserId: managerG.userId, isEscalation: true }).expect(201);
    });
  });

  describe('transfer-candidates', () => {
    const candidates = async (session: Session, ticketId: string, query = ''): Promise<Candidate[]> =>
      ((await api(app, session).get(`/tickets/${ticketId}/transfer-candidates${query}`).expect(200)).body as {
        items: Candidate[];
      }).items;

    it('lists eligible people only', async () => {
      const ticket = await create(staff24);
      const items = await candidates(staff24, ticket.id);
      const emails = items.map((c) => c.email);
      expect(emails).toContain('staffb@24buy7.test');
      expect(emails).toContain('admin@24buy7.test');
      expect(emails).not.toContain('staff@24buy7.test');
      expect(emails).not.toContain('director@24buy7.test');
      expect(emails).not.toContain('gone@24buy7.test');
      expect(emails).not.toContain('ravi.refiller@example.com');
      expect(emails).not.toContain('staff@grabbit.test');
      expect(emails).not.toContain('admin@snackbay.test');
      expect(items.length).toBeLessThanOrEqual(20);
    });

    it('a Grabbit ticket offers Grabbit people and 24buy7 people, not other client orgs', async () => {
      const ticket = await create(staffG);
      const emails = (await candidates(staffG, ticket.id)).map((c) => c.email);
      expect(emails).toContain('manager@grabbit.test');
      expect(emails).toContain('staff@24buy7.test');
      expect(emails).not.toContain('admin@snackbay.test');
      expect(emails).not.toContain('ravi.refiller+1@example.com');
    });

    it('escalation lists only the person you report to', async () => {
      const ticket = await create(staff24);
      const emails = (await candidates(staff24, ticket.id, '?isEscalation=true')).map((c) => c.email);
      expect(emails).toEqual(['manager24@24buy7.test']);
      await api(app, staff24).get(`/tickets/${ticket.id}/transfer-candidates?isEscalation=maybe`).expect(400);
    });

    it('search matches name or email, with literal wildcards', async () => {
      const ticket = await create(staff24);
      expect((await candidates(staff24, ticket.id, '?search=manager24')).map((c) => c.email)).toEqual([
        'manager24@24buy7.test',
      ]);
      expect(await candidates(staff24, ticket.id, '?search=%25')).toEqual([]);
    });

    it('only the owner who can see the ticket may ask', async () => {
      const ticket = await create(staff24);
      await api(app, staffG).get(`/tickets/${ticket.id}/transfer-candidates`).expect(404);
      await api(app, admin).get(`/tickets/${ticket.id}/transfer-candidates`).expect(403);
    });
  });

  it('a non-owner who can see the ticket cannot transfer it; a stranger gets 404', async () => {
    const ticket = await create(staff24);
    await send(admin, ticket.id, { toUserId: staff24b.userId }).expect(403);
    await send(staffG, ticket.id, { toUserId: staff24b.userId }).expect(404);
  });
});
