import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TicketTransfer } from '../src/tickets/ticket-transfer.entity';
import { api, createTestApp, login, Session } from './helpers';

interface TransferRow {
  ticketId: string;
  number: string;
  title: string;
  to: string;
  workingHoursWaited: number;
  organization: { id: string; name: string };
}
interface OverviewBody {
  thresholdHours: number;
  byStatus: { open: number; inProgress: number; waiting: number; waitingByReason: Record<string, number> };
  byOrganization: Array<{ organizationId: string; name: string; open: number; total: number }>;
  pendingEscalations: TransferRow[];
  notPickedUp: TransferRow[];
  oldestOpen: Array<{ ticketId: string; status: string; ageDays: number; owner: { id: string } }>;
  approvalsWaiting: unknown[];
}
interface TicketBody {
  id: string;
  pendingTransfer: { id: string } | null;
}

describe('Director overview', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: Session;
  let director: Session;
  let staff24: Session;
  let managerG: Session;
  let refiller: Session;

  const overview = async (session: Session, query = ''): Promise<OverviewBody> =>
    (await api(app, session).get(`/overview${query}`).expect(200)).body as OverviewBody;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    staff24 = await login(app, 'staff@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    refiller = await login(app, 'ravi.refiller@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  it('the Director gets the overview with the expected shape', async () => {
    const body = await overview(director);
    expect(body.thresholdHours).toBe(4);
    expect(typeof body.byStatus.open).toBe('number');
    expect(typeof body.byStatus.inProgress).toBe('number');
    expect(typeof body.byStatus.waiting).toBe('number');
    expect(Object.keys(body.byStatus.waitingByReason).sort()).toEqual(
      ['APPROVAL', 'CLIENT_OR_PARTNER', 'OTHER_TEAM', 'PART'],
    );
    expect(Array.isArray(body.byOrganization)).toBe(true);
    expect(Array.isArray(body.pendingEscalations)).toBe(true);
    expect(Array.isArray(body.notPickedUp)).toBe(true);
    expect(body.oldestOpen.length).toBeLessThanOrEqual(10);
    expect(body.approvalsWaiting).toEqual([]);
  });

  it('the Super Admin gets 200', async () => {
    await overview(admin);
  });

  it('24buy7 staff, a client manager and a refiller get 403', async () => {
    await api(app, staff24).get('/overview').expect(403);
    await api(app, managerG).get('/overview').expect(403);
    await api(app, refiller).get('/overview').expect(403);
  });

  it('rejects a malformed organization filter', async () => {
    await api(app, director).get('/overview?organizationId=nope').expect(400);
  });

  it('the threshold setting: Director refused, Super Admin allowed, range enforced', async () => {
    await api(app, director).put('/settings/not-picked-up-threshold', { hours: 6 }).expect(403);
    await api(app, admin).put('/settings/not-picked-up-threshold', { hours: 0 }).expect(400);
    await api(app, admin).put('/settings/not-picked-up-threshold', { hours: 73 }).expect(400);
    await api(app, admin).put('/settings/not-picked-up-threshold', { hours: 2.5 }).expect(400);
    const saved = await api(app, admin).put('/settings/not-picked-up-threshold', { hours: 6 }).expect(200);
    expect(saved.body.hours).toBe(6);
    expect((await api(app, director).get('/settings/not-picked-up-threshold').expect(200)).body.hours).toBe(6);
    await api(app, staff24).get('/settings/not-picked-up-threshold').expect(403);
    expect((await overview(director)).thresholdHours).toBe(6);
    await api(app, admin).put('/settings/not-picked-up-threshold', { hours: 4 }).expect(200);
  });

  it('an old pending transfer shows in Not picked up and, when an escalation, in Pending escalations', async () => {
    const ticket = (
      await api(app, staff24)
        .post('/tickets', { title: 'Overview stale', description: 'Waiting a long time', type: 'GENERAL' })
        .expect(201)
    ).body as TicketBody;
    const sent = (
      await api(app, staff24)
        .post(`/tickets/${ticket.id}/transfers`, { toUserId: admin.userId, note: 'Please look', isEscalation: false })
        .expect(201)
    ).body as TicketBody;

    // A fresh transfer has not waited long enough.
    expect((await overview(director)).notPickedUp.map((r) => r.ticketId)).not.toContain(ticket.id);

    // Push it two weeks into the past so it exceeds the threshold whatever time the test runs.
    const created = new Date(Date.now() - 14 * 24 * 3_600_000);
    await dataSource
      .getRepository(TicketTransfer)
      .update({ id: sent.pendingTransfer?.id as string }, { createdAt: created, isEscalation: true });

    const body = await overview(director);
    const row = body.notPickedUp.find((r) => r.ticketId === ticket.id);
    expect(row).toBeDefined();
    expect(row?.workingHoursWaited).toBeGreaterThan(4);
    expect(row?.to).toBe('Asha Admin');
    expect(body.pendingEscalations.map((r) => r.ticketId)).toContain(ticket.id);
    const waits = body.notPickedUp.map((r) => r.workingHoursWaited);
    expect(waits).toEqual([...waits].sort((a, b) => b - a));

    // Organization filter: the 24buy7 ticket vanishes when filtering to another organization.
    const grabbit = body.byOrganization.find((o) => o.name !== row?.organization.name);
    if (grabbit) {
      const filtered = await overview(director, `?organizationId=${grabbit.organizationId}`);
      expect(filtered.notPickedUp.map((r) => r.ticketId)).not.toContain(ticket.id);
    }
    const own = await overview(director, `?organizationId=${row?.organization.id}`);
    expect(own.notPickedUp.map((r) => r.ticketId)).toContain(ticket.id);
    expect(body.oldestOpen.map((t) => t.ticketId)).toContain(ticket.id);
  });
});
