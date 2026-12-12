import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { api, createTestApp, login, Session } from './helpers';

interface Person {
  id: string;
  fullName: string;
  role: string;
}
interface TicketBody {
  id: string;
  status: string;
  outcome: string | null;
  resolvedAt: string | null;
  owner: { id: string };
  resolvedBy: { id: string } | null;
  pendingTransfer: { id: string } | null;
  comments: Array<{ id: string; body: string; fromDirector: boolean; author: Person }>;
  events: Array<{ type: string; details: Record<string, unknown> | null }>;
  allowedActions: string[];
}
interface VisibilityBody {
  roles: string[];
  updatedAt: string | null;
  updatedBy: { id: string; fullName: string } | null;
}

describe('Tickets: comments, reopen and the visibility setting', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: Session;
  let director: Session;
  let staff24: Session;
  let staff24b: Session;
  let staffG: Session;
  let managerG: Session;
  let ravi: Session;

  const create = async (session: Session): Promise<TicketBody> =>
    (await api(app, session).post('/tickets', { title: 'Coin jam', description: 'Eats coins', type: 'GENERAL' }).expect(201))
      .body as TicketBody;
  const detail = async (session: Session, id: string): Promise<TicketBody> =>
    (await api(app, session).get(`/tickets/${id}`).expect(200)).body as TicketBody;
  const resolve = async (session: Session, id: string): Promise<TicketBody> =>
    (await api(app, session).post(`/tickets/${id}/resolve`, { outcome: 'Fixed the jam' }).expect(200)).body as TicketBody;
  const resolvedBy = async (session: Session): Promise<TicketBody> => resolve(session, (await create(session)).id);
  const eventTypes = (ticket: TicketBody): string[] => ticket.events.map((e) => e.type);

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    staff24 = await login(app, 'staff@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    ravi = await login(app, 'ravi.refiller@example.com');
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as {
      items: Array<{ id: string; isParent: boolean }>;
    };
    const parent = orgs.items.find((o) => o.isParent) as { id: string };
    await api(app, admin)
      .post('/users', {
        email: 'staffb2@24buy7.test',
        password: 'TestPassw0rd!',
        fullName: 'Second Staff',
        role: 'STAFF',
        organizationId: parent.id,
      })
      .expect(201);
    staff24b = await login(app, 'staffb2@24buy7.test');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('comments', () => {
    it('the owner, a same-org manager and the Director can comment; the Director is highlighted', async () => {
      const ticket = await create(staffG);
      const url = `/tickets/${ticket.id}/comments`;
      const first = (await api(app, staffG).post(url, { body: '  Checked on site  ' }).expect(201)).body as TicketBody;
      expect(first.comments).toHaveLength(1);
      expect(first.comments[0].body).toBe('Checked on site');
      expect(first.comments[0].fromDirector).toBe(false);
      expect(first.allowedActions).toContain('comment');
      await api(app, managerG).post(url, { body: 'Please update the customer' }).expect(201);
      const last = (await api(app, director).post(url, { body: 'Urgent, keep me posted' }).expect(201)).body as TicketBody;
      expect(last.comments.map((c) => c.fromDirector)).toEqual([false, false, true]);
      expect(last.comments[2].author.role).toBe('DIRECTOR');
      expect(eventTypes(last)).toEqual(['CREATED', 'COMMENTED', 'COMMENTED', 'COMMENTED']);
      expect(last.events[1].details).toEqual({ commentId: first.comments[0].id });
    });

    it('a pending receiver from another organization can comment', async () => {
      const ticket = await create(staffG);
      await api(app, staffG)
        .post(`/tickets/${ticket.id}/transfers`, { toUserId: staff24.userId, note: 'Please look' })
        .expect(201);
      const after = (await api(app, staff24).post(`/tickets/${ticket.id}/comments`, { body: 'Looking now' }).expect(201))
        .body as TicketBody;
      expect(after.comments[0].author.id).toBe(staff24.userId);
      expect(after.pendingTransfer).not.toBeNull();
    });

    it('comments work on a RESOLVED ticket', async () => {
      const ticket = await resolvedBy(staffG);
      const after = (await api(app, managerG).post(`/tickets/${ticket.id}/comments`, { body: 'Thanks' }).expect(201))
        .body as TicketBody;
      expect(after.status).toBe('RESOLVED');
      expect(after.comments).toHaveLength(1);
    });

    it('someone who cannot see the ticket gets 404; bad bodies get 400', async () => {
      const ticket = await create(staffG);
      const url = `/tickets/${ticket.id}/comments`;
      await api(app, ravi).post(url, { body: 'hello' }).expect(404);
      await api(app, staff24).post(url, { body: 'hello' }).expect(404);
      await api(app, staffG).post(url, { body: '   ' }).expect(400);
      await api(app, staffG).post(url, {}).expect(400);
      await api(app, staffG).post(url, { body: 'x'.repeat(2001) }).expect(400);
      expect((await detail(staffG, ticket.id)).comments).toHaveLength(0);
    });

    it('there is no edit or delete route', async () => {
      const ticket = await create(staffG);
      const posted = (await api(app, staffG).post(`/tickets/${ticket.id}/comments`, { body: 'one' }).expect(201))
        .body as TicketBody;
      const commentUrl = `/tickets/${ticket.id}/comments/${posted.comments[0].id}`;
      await api(app, staffG).patch(commentUrl, { body: 'changed' }).expect(404);
      await api(app, staffG).delete(commentUrl).expect(404);
      await api(app, staffG).delete(`/tickets/${ticket.id}/comments`).expect(404);
      await request(app.getHttpServer()).put(`/api${commentUrl}`).expect(404);
    });
  });

  describe('reopen', () => {
    it('the resolver reopens: IN_PROGRESS, owner is the resolver, outcome cleared', async () => {
      const ticket = await resolvedBy(staff24);
      expect(ticket.allowedActions).toEqual(['reopen', 'comment']);
      await api(app, staff24).post(`/tickets/${ticket.id}/reopen`, {}).expect(400);
      await api(app, staff24).post(`/tickets/${ticket.id}/reopen`, { reason: '   ' }).expect(400);
      const reopened = (
        await api(app, staff24).post(`/tickets/${ticket.id}/reopen`, { reason: '  Jam is back  ' }).expect(200)
      ).body as TicketBody;
      expect(reopened.status).toBe('IN_PROGRESS');
      expect(reopened.owner.id).toBe(staff24.userId);
      expect(reopened.outcome).toBeNull();
      expect(reopened.resolvedBy).toBeNull();
      expect(reopened.resolvedAt).toBeNull();
      expect(reopened.allowedActions).toEqual(['wait', 'resolve', 'transfer', 'comment']);
      const event = reopened.events[reopened.events.length - 1];
      expect(event.type).toBe('REOPENED');
      expect(event.details).toEqual({
        reason: 'Jam is back',
        previousOutcome: 'Fixed the jam',
        resolvedById: staff24.userId,
        newOwnerId: staff24.userId,
      });
    });

    it('a reopen of a ticket that is not resolved gives 409', async () => {
      const ticket = await create(staffG);
      await api(app, staffG).post(`/tickets/${ticket.id}/reopen`, { reason: 'x' }).expect(409);
    });

    it('a same-org manager overrides; the event is REOPENED_BY_OVERRIDE and the resolver owns it again', async () => {
      const ticket = await resolvedBy(staffG);
      expect((await detail(managerG, ticket.id)).allowedActions).toEqual(['reopen', 'comment']);
      const reopened = (
        await api(app, managerG).post(`/tickets/${ticket.id}/reopen`, { reason: 'Customer called again' }).expect(200)
      ).body as TicketBody;
      expect(reopened.status).toBe('IN_PROGRESS');
      expect(reopened.owner.id).toBe(staffG.userId);
      expect(eventTypes(reopened).pop()).toBe('REOPENED_BY_OVERRIDE');
    });

    it('the Super Admin overrides on another organization; the Director and unrelated people cannot', async () => {
      const ticket = await resolvedBy(staffG);
      const asDirector = await detail(director, ticket.id);
      expect(asDirector.allowedActions).toEqual(['comment']);
      await api(app, director).post(`/tickets/${ticket.id}/reopen`, { reason: 'no' }).expect(403);

      // staff24 becomes a participant (and a non-resolver) through a rejected transfer.
      const other = await create(staffG);
      const sent = (
        await api(app, staffG).post(`/tickets/${other.id}/transfers`, { toUserId: staff24.userId, note: 'n' }).expect(201)
      ).body as TicketBody;
      await api(app, staff24)
        .post(`/tickets/${other.id}/transfers/${sent.pendingTransfer?.id}/reject`, { reason: 'Not mine' })
        .expect(200);
      await resolve(staffG, other.id);
      expect((await detail(staff24, other.id)).allowedActions).toEqual(['comment']);
      await api(app, staff24).post(`/tickets/${other.id}/reopen`, { reason: 'no' }).expect(403);

      const reopened = (await api(app, admin).post(`/tickets/${ticket.id}/reopen`, { reason: 'Admin check' }).expect(200))
        .body as TicketBody;
      expect(reopened.status).toBe('IN_PROGRESS');
      expect(eventTypes(reopened).pop()).toBe('REOPENED_BY_OVERRIDE');
    });

    it('a manager of another organization gets 404 (cannot see the ticket)', async () => {
      const ticket = await resolvedBy(staff24);
      await api(app, managerG).post(`/tickets/${ticket.id}/reopen`, { reason: 'x' }).expect(404);
    });

    it('if the resolver is deactivated, the override makes the actor the owner', async () => {
      const ticket = await resolvedBy(staffG);
      await dataSource.query('UPDATE users SET is_active = 0 WHERE id = ?', [staffG.userId]);
      try {
        const reopened = (
          await api(app, managerG).post(`/tickets/${ticket.id}/reopen`, { reason: 'Resolver left' }).expect(200)
        ).body as TicketBody;
        expect(reopened.owner.id).toBe(managerG.userId);
        const event = reopened.events[reopened.events.length - 1];
        expect(event.details).toMatchObject({ resolvedById: staffG.userId, newOwnerId: managerG.userId });
      } finally {
        await dataSource.query('UPDATE users SET is_active = 1 WHERE id = ?', [staffG.userId]);
      }
    });
  });

  describe('ticket visibility setting', () => {
    const url = '/settings/ticket-visibility';

    afterAll(async () => {
      await api(app, admin).put(url, { roles: ['ADMIN', 'MANAGER'] }).expect(200);
    });

    it('the Super Admin reads and changes it; DIRECTOR is always stored', async () => {
      const before = (await api(app, admin).get(url).expect(200)).body as VisibilityBody;
      expect(before.roles).toEqual(expect.arrayContaining(['DIRECTOR', 'ADMIN', 'MANAGER']));
      const set = (await api(app, admin).put(url, { roles: ['MANAGER', 'MANAGER'] }).expect(200)).body as VisibilityBody;
      expect(set.roles).toEqual(['DIRECTOR', 'MANAGER']);
      expect(set.updatedBy?.id).toBe(admin.userId);
      expect(set.updatedAt).not.toBeNull();
      const empty = (await api(app, admin).put(url, { roles: [] }).expect(200)).body as VisibilityBody;
      expect(empty.roles).toEqual(['DIRECTOR']);
      await api(app, admin).put(url, { roles: ['ADMIN', 'MANAGER'] }).expect(200);
    });

    it('the Director may read but not change it; client users get 403 on both', async () => {
      await api(app, director).get(url).expect(200);
      await api(app, director).put(url, { roles: ['STAFF'] }).expect(403);
      for (const session of [managerG, staffG, staff24, ravi]) {
        await api(app, session).get(url).expect(403);
        await api(app, session).put(url, { roles: ['STAFF'] }).expect(403);
      }
    });

    it('rejects REFILLER, DIRECTOR, unknown roles and a non-array', async () => {
      for (const roles of [['REFILLER'], ['DIRECTOR'], ['FOO'], ['STAFF', 'FOO']]) {
        await api(app, admin).put(url, { roles }).expect(400);
      }
      await api(app, admin).put(url, {}).expect(400);
      await api(app, admin).put(url, { roles: 'STAFF' }).expect(400);
    });

    it('every signed-in user can ask whether they see all tickets, and it follows the setting', async () => {
      const mine = async (session: Session): Promise<boolean> =>
        ((await api(app, session).get(`${url}/me`).expect(200)).body as { canSeeAllTickets: boolean }).canSeeAllTickets;
      expect(await mine(admin)).toBe(true);
      expect(await mine(director)).toBe(true);
      expect(await mine(managerG)).toBe(true);
      expect(await mine(staff24)).toBe(false);
      expect(await mine(ravi)).toBe(false);
      await api(app, admin).put(url, { roles: ['ADMIN', 'MANAGER', 'STAFF'] }).expect(200);
      expect(await mine(staff24)).toBe(true);
      expect(await mine(ravi)).toBe(false);
      await api(app, admin).put(url, { roles: ['ADMIN', 'MANAGER'] }).expect(200);
    });

    it('a change applies immediately', async () => {
      const ticket = await create(staff24);
      await api(app, staff24b).get(`/tickets/${ticket.id}`).expect(404);
      await api(app, admin).put(url, { roles: ['ADMIN', 'MANAGER', 'STAFF'] }).expect(200);
      await api(app, staff24b).get(`/tickets/${ticket.id}`).expect(200);
      await api(app, admin).put(url, { roles: ['ADMIN', 'MANAGER'] }).expect(200);
      await api(app, staff24b).get(`/tickets/${ticket.id}`).expect(404);
    });
  });
});
