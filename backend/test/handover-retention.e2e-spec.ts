import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { TicketRetentionService } from '../src/tickets/ticket-retention.service';
import { api, createTestApp, login, Session } from './helpers';

interface TicketBody {
  id: string;
  status: string;
  owner: { id: string };
  pendingTransfer: { id: string } | null;
  transfers: Array<{ id: string; status: string; responseReason: string | null }>;
  events: Array<{ type: string; details: Record<string, unknown> | null }>;
  allowedActions: string[];
}
interface OpenWork {
  ownedOpenTickets: number;
  pendingIncomingTransfers: number;
}

describe('Deactivation hand-over and retention', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: Session;
  let staff24: Session;
  let helper: Session;
  let sender: Session;
  let managerG: Session;
  let staffG: Session;
  let parentOrgId: string;

  const create = async (session: Session): Promise<TicketBody> =>
    (await api(app, session).post('/tickets', { title: 'Coin jam', description: 'Eats coins', type: 'GENERAL' }).expect(201))
      .body as TicketBody;
  const detail = async (session: Session, id: string): Promise<TicketBody> =>
    (await api(app, session).get(`/tickets/${id}`).expect(200)).body as TicketBody;
  const send = (session: Session, ticketId: string, to: Session, note = 'please') =>
    api(app, session).post(`/tickets/${ticketId}/transfers`, { toUserId: to.userId, note });
  const act = (session: Session, ticketId: string, transferId: string, action: string, body?: object) =>
    api(app, session).post(`/tickets/${ticketId}/transfers/${transferId}/${action}`, body);
  const setActive = (by: Session, userId: string, isActive: boolean) =>
    api(app, by).patch(`/users/${userId}`, { isActive });
  const openWork = (by: Session, userId: string) => api(app, by).get(`/users/${userId}/open-work`);
  const createUser = async (email: string, role: string, organizationId: string): Promise<Session> => {
    await api(app, admin)
      .post('/users', { email, password: 'TestPassw0rd!', fullName: email.split('@')[0].replace(/[^a-z]/gi, ''), role, organizationId })
      .expect(201);
    return login(app, email);
  };

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    admin = await login(app, 'admin@24buy7.test');
    staff24 = await login(app, 'staff@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as {
      items: Array<{ id: string; isParent: boolean }>;
    };
    parentOrgId = (orgs.items.find((o) => o.isParent) as { id: string }).id;
    helper = await createUser('helper@24buy7.test', 'STAFF', parentOrgId);
    sender = await createUser('sender@24buy7.test', 'STAFF', parentOrgId);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('deactivating a user who owns open tickets', () => {
    it('moves open tickets to the acting admin and settles pending transfers', async () => {
      const open1 = await create(staff24);
      const open2 = await create(staff24);
      const resolved = await create(staff24);
      await api(app, staff24).post(`/tickets/${resolved.id}/start`).expect(200);
      await api(app, staff24).post(`/tickets/${resolved.id}/resolve`, { outcome: 'done' }).expect(200);
      // outgoing: staff24 -> helper (stays pending)
      const outgoing = await create(staff24);
      const outgoingId = ((await send(staff24, outgoing.id, helper).expect(201)).body as TicketBody).pendingTransfer
        ?.id as string;
      // incoming: sender -> staff24
      const incoming = await create(sender);
      const incomingId = ((await send(sender, incoming.id, staff24).expect(201)).body as TicketBody).pendingTransfer
        ?.id as string;

      await api(app, staff24).get(`/users/${staff24.userId}/open-work`).expect(403);
      expect((await openWork(admin, staff24.userId).expect(200)).body).toEqual({
        ownedOpenTickets: 3,
        pendingIncomingTransfers: 1,
      });

      await setActive(admin, staff24.userId, false).expect(200);

      for (const t of [open1, open2, outgoing]) {
        const after = await detail(admin, t.id);
        expect(after.owner.id).toBe(admin.userId);
        const event = after.events.find((e) => e.type === 'REASSIGNED');
        expect(event?.details).toMatchObject({ fromUserId: staff24.userId, toUserId: admin.userId, reason: 'OWNER_DEACTIVATED' });
        expect(after.status).toBe('OPEN');
      }
      const resolvedAfter = await detail(admin, resolved.id);
      expect(resolvedAfter.owner.id).toBe(staff24.userId);
      expect(resolvedAfter.events.some((e) => e.type === 'REASSIGNED')).toBe(false);

      const incomingAfter = await detail(sender, incoming.id);
      expect(incomingAfter.owner.id).toBe(sender.userId);
      expect(incomingAfter.pendingTransfer).toBeNull();
      expect(incomingAfter.transfers[0]).toMatchObject({ status: 'REJECTED', responseReason: 'Receiver was deactivated' });
      const rejectEvent = incomingAfter.events.find((e) => e.type === 'TRANSFER_REJECTED');
      expect(rejectEvent?.details).toMatchObject({ transferId: incomingId, automatic: true });

      // the outgoing transfer stays pending; the admin (now owner) can withdraw it, the receiver cannot
      const outgoingAfter = await detail(admin, outgoing.id);
      expect(outgoingAfter.pendingTransfer?.id).toBe(outgoingId);
      expect(outgoingAfter.allowedActions).toContain('withdraw');
      await act(helper, outgoing.id, outgoingId, 'withdraw').expect(403);
      await act(admin, outgoing.id, outgoingId, 'withdraw').expect(200);

      // the admin sends a reassigned ticket on; a reject returns it to the admin
      const sentOn = (await send(admin, open1.id, helper).expect(201)).body as TicketBody;
      await act(helper, open1.id, sentOn.pendingTransfer?.id as string, 'reject', { reason: 'not mine' }).expect(200);
      expect((await detail(admin, open1.id)).owner.id).toBe(admin.userId);

      // reactivating does not move anything
      await setActive(admin, staff24.userId, true).expect(200);
      expect((await detail(admin, open2.id)).owner.id).toBe(admin.userId);
    });

    it('a Grabbit manager receives the tickets of a Grabbit staff member', async () => {
      const ticket = await create(staffG);
      await setActive(managerG, staffG.userId, false).expect(200);
      const after = await detail(managerG, ticket.id);
      expect(after.owner.id).toBe(managerG.userId);
      await setActive(managerG, staffG.userId, true).expect(200);
    });

    it('open-work follows the same scope rules as changing status', async () => {
      await openWork(managerG, staff24.userId).expect(404);
      await openWork(staffG, managerG.userId).expect(403);
      await openWork(admin, admin.userId).expect(403);
    });
  });

  describe('retention', () => {
    it('deletes only tickets resolved more than 6 months ago, with their child rows', async () => {
      const staffUser = staff24.userId;
      const orgId = parentOrgId;
      const insertTicket = async (num: string, status: string, resolvedAt: Date | null, createdAt: Date) => {
        const id = randomUUID();
        await dataSource.query(
          `INSERT INTO tickets (id, number, organization_id, title, description, status, created_by_id, owner_id, resolved_by_id, resolved_at, created_at, updated_at)
           VALUES (?, ?, ?, 'Old', 'Old', ?, ?, ?, ?, ?, ?, ?)`,
          [id, num, orgId, status, staffUser, staffUser, resolvedAt ? staffUser : null, resolvedAt, createdAt, createdAt],
        );
        return id;
      };
      const months = (n: number): Date => {
        const d = new Date();
        d.setUTCMonth(d.getUTCMonth() - n);
        return d;
      };
      const old = await insertTicket('TST-000001', 'RESOLVED', months(7), months(8));
      const recent = await insertTicket('TST-000002', 'RESOLVED', months(5), months(6));
      const ancientOpen = await insertTicket('TST-000003', 'OPEN', null, months(24));
      await dataSource.query(`INSERT INTO ticket_comments (id, ticket_id, author_id, body) VALUES (?, ?, ?, 'c')`, [randomUUID(), old, staffUser]);
      await dataSource.query(`INSERT INTO ticket_events (ticket_id, actor_id, type) VALUES (?, ?, 'CREATED')`, [old, staffUser]);
      await dataSource.query(`INSERT INTO ticket_participants (ticket_id, user_id) VALUES (?, ?)`, [old, staffUser]);
      await dataSource.query(
        `INSERT INTO ticket_transfers (id, ticket_id, from_user_id, to_user_id, status) VALUES (?, ?, ?, ?, 'REJECTED')`,
        [randomUUID(), old, staffUser, admin.userId],
      );

      expect(await app.get(TicketRetentionService).purgeOld()).toBe(1);

      const exists = async (id: string) =>
        ((await dataSource.query('SELECT COUNT(*) AS c FROM tickets WHERE id = ?', [id])) as Array<{ c: string }>)[0].c;
      expect(Number(await exists(old))).toBe(0);
      expect(Number(await exists(recent))).toBe(1);
      expect(Number(await exists(ancientOpen))).toBe(1);
      for (const table of ['ticket_comments', 'ticket_events', 'ticket_participants', 'ticket_transfers']) {
        const rows = (await dataSource.query(`SELECT COUNT(*) AS c FROM ${table} WHERE ticket_id = ?`, [old])) as Array<{ c: string }>;
        expect(Number(rows[0].c)).toBe(0);
      }
    });
  });
});
