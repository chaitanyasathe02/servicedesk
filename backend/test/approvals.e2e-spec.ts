import { INestApplication } from '@nestjs/common';
import { api, createTestApp, login, Session } from './helpers';

interface Step {
  action: string;
  actor: { id: string };
  toUser: { id: string } | null;
  note: string | null;
}
interface ApprovalBody {
  id: string;
  status: string;
  description: string;
  amount: number | null;
  isVerbal: boolean;
  currentApprover: { id: string };
  decisionReason: string | null;
  steps: Step[];
  canAnswer: boolean;
  canCancel: boolean;
  forwardTargets: Array<{ id: string }>;
}
interface TicketBody {
  id: string;
  status: string;
  waitingReason: string | null;
  owner: { id: string };
  allowedActions: string[];
  approvals: ApprovalBody[];
  approvalTargets: Array<{ id: string }>;
  escalationTargets: Array<{ id: string }>;
  pendingTransfer: { id: string } | null;
  events: Array<{ type: string }>;
}
interface ListBody {
  items: Array<{ id: string; ticket: { id: string }; status: string }>;
  total: number;
}

// Approvals follow the reporting persons: Sam (staff) asks Ops or Finance; Ops sends up to the Super Admin;
// the Super Admin's reporting person is the Director.
describe('Approvals', () => {
  let app: INestApplication;
  let admin: Session;
  let director: Session;
  let sam: Session;
  let samB: Session;
  let ops: Session;
  let finance: Session;
  let staffG: Session;
  let managerG: Session;
  let ravi: Session;

  const tickets = (s: Session) => api(app, s);
  const create = async (s: Session = sam): Promise<TicketBody> =>
    (await tickets(s).post('/tickets', { title: 'Needs money', description: 'Spend', type: 'GENERAL' }).expect(201)).body as TicketBody;
  const detail = async (s: Session, id: string): Promise<TicketBody> =>
    (await tickets(s).get(`/tickets/${id}`).expect(200)).body as TicketBody;
  const ask = (s: Session, ticketId: string, approverId: string, extra: object = {}) =>
    tickets(s).post(`/tickets/${ticketId}/approvals`, { approverId, description: 'Part', ...extra });
  const askOk = async (ticketId: string, approver: Session, extra: object = {}): Promise<TicketBody> =>
    (await ask(sam, ticketId, approver.userId, extra).expect(201)).body as TicketBody;
  const answer = (s: Session, ticketId: string, requestId: string, action: string, body: object) =>
    tickets(s).post(`/tickets/${ticketId}/approvals/${requestId}/${action}`, body);
  const patchPersons = (user: Session, ids: string[]) =>
    api(app, admin).patch(`/users/${user.userId}`, { reportingPersonIds: ids }).expect(200);

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    sam = await login(app, 'staff@24buy7.test');
    ops = await login(app, 'ops@24buy7.test');
    finance = await login(app, 'finance@24buy7.test');
    staffG = await login(app, 'staff@grabbit.test');
    managerG = await login(app, 'manager@grabbit.test');
    ravi = await login(app, 'ravi.refiller@example.com');
    const created = (
      await api(app, admin)
        .post('/users', { email: 'sam.b@24buy7.test', password: 'TestPassw0rd!', fullName: 'Sam Bee', role: 'STAFF', organizationId: await parentId() })
        .expect(201)
    ).body as { id: string };
    expect(created.id).toBeDefined();
    samB = await login(app, 'sam.b@24buy7.test');
    await patchPersons(sam, [ops.userId, finance.userId]);
    await patchPersons(ops, [admin.userId]);
    await patchPersons(admin, [director.userId]);
    await patchPersons(staffG, [managerG.userId]);
  });

  async function parentId(): Promise<string> {
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as {
      items: Array<{ id: string; isParent: boolean }>;
    };
    return (orgs.items.find((o) => o.isParent) as { id: string }).id;
  }

  afterAll(async () => {
    await app.close();
  });

  describe('requesting', () => {
    it('the owner asks a reporting person; the ticket goes to WAITING for approval', async () => {
      const t = await create();
      const before = await detail(sam, t.id);
      expect(before.allowedActions).toEqual(expect.arrayContaining(['requestApproval', 'recordVerbal', 'transfer']));
      expect(before.approvalTargets.map((p) => p.id).sort()).toEqual([ops.userId, finance.userId].sort());

      const after = await askOk(t.id, ops, { description: 'Part for the coin unit', amount: 8000 });
      expect(after.status).toBe('WAITING');
      expect(after.waitingReason).toBe('APPROVAL');
      expect(after.owner.id).toBe(sam.userId);
      expect(after.approvals).toHaveLength(1);
      expect(after.approvals[0]).toMatchObject({ status: 'PENDING', amount: 8000, isVerbal: false, canCancel: true });
      expect(after.approvals[0].currentApprover.id).toBe(ops.userId);
      expect(after.approvals[0].steps.map((s) => s.action)).toEqual(['REQUESTED']);
      expect(after.events.map((e) => e.type)).toEqual(expect.arrayContaining(['WAITING', 'APPROVAL_REQUESTED']));
      expect(after.allowedActions).not.toContain('transfer');
    });

    it('validates who, what and how much', async () => {
      const t = await create();
      await ask(sam, t.id, admin.userId).expect(400);
      await ask(sam, t.id, ravi.userId).expect(400);
      await ask(sam, t.id, ops.userId, { description: '' }).expect(400);
      await ask(sam, t.id, ops.userId, { amount: 0 }).expect(400);
      await ask(sam, t.id, ops.userId, { amount: -5 }).expect(400);
      await ask(sam, t.id, ops.userId, { amount: 10.123 }).expect(400);
      await ask(sam, t.id, 'nope').expect(400);
      await askOk(t.id, ops, { amount: 500.5 });
    });

    it('only the owner asks; refillers get 403; client tickets get 400', async () => {
      const t = await create();
      await ask(samB, t.id, ops.userId).expect(404);
      await tickets(director).post(`/tickets/${t.id}/approvals`, { approverId: ops.userId, description: 'x' }).expect(403);
      await ask(ravi, t.id, ops.userId).expect(403);
      const g = await create(staffG);
      const res = await ask(staffG, g.id, managerG.userId).expect(400);
      expect((res.body as { message: string }).message).toBe('Approvals are available for 24buy7 tickets only for now');
      expect((await detail(staffG, g.id)).allowedActions).not.toContain('requestApproval');
    });

    it('allows several open requests, even to the same person, up to 20', async () => {
      const t = await create();
      await askOk(t.id, ops, { description: 'Part', amount: 8000 });
      await askOk(t.id, ops, { description: 'Courier', amount: 500 });
      const three = await askOk(t.id, finance, { description: 'Budget note' });
      expect(three.approvals).toHaveLength(3);
      expect(three.approvals.every((a) => a.status === 'PENDING')).toBe(true);
      expect(three.status).toBe('WAITING');
      expect(three.allowedActions).toContain('requestApproval');
      expect(three.allowedActions).not.toContain('transfer');
      expect(three.events.filter((e) => e.type === 'WAITING')).toHaveLength(1);
      for (let i = 3; i < 20; i += 1) {
        await ask(sam, t.id, ops.userId, { description: `More ${i}` }).expect(201);
      }
      await ask(sam, t.id, ops.userId).expect(400);
    });
  });

  describe('answering', () => {
    it('only the current approver answers; outsiders cannot even see the ticket', async () => {
      const t = await create();
      const r = (await askOk(t.id, ops)).approvals[0];
      await answer(finance, t.id, r.id, 'approve', { reason: 'ok' }).expect(404);
      await answer(samB, t.id, r.id, 'approve', { reason: 'ok' }).expect(404);
      await answer(sam, t.id, r.id, 'approve', { reason: 'ok' }).expect(403);
      await answer(ops, t.id, r.id, 'approve', {}).expect(400);
      const seen = await detail(ops, t.id);
      expect(seen.approvals[0]).toMatchObject({ canAnswer: true });
      const done = (await answer(ops, t.id, r.id, 'approve', { reason: 'Go ahead' }).expect(200)).body as TicketBody;
      expect(done.approvals[0]).toMatchObject({ status: 'APPROVED', decisionReason: 'Go ahead', canAnswer: false });
      expect(done.status).toBe('WAITING');
      await answer(ops, t.id, r.id, 'approve', { reason: 'again' }).expect(409);
      await answer(ops, t.id, r.id, 'reject', { reason: 'no' }).expect(409);
    });

    it('reject is final too', async () => {
      const t = await create();
      const r = (await askOk(t.id, ops)).approvals[0];
      await answer(ops, t.id, r.id, 'reject', { reason: 'Too costly' }).expect(200);
      await answer(ops, t.id, r.id, 'approve', { reason: 'changed my mind' }).expect(409);
      expect((await detail(sam, t.id)).approvals[0].status).toBe('REJECTED');
    });

    it('send up goes only to the approver\'s own reporting persons; the old approver is out', async () => {
      const t = await create();
      const r = (await askOk(t.id, ops)).approvals[0];
      await answer(ops, t.id, r.id, 'forward', { toUserId: finance.userId, note: 'x' }).expect(400);
      await answer(ops, t.id, r.id, 'forward', { toUserId: admin.userId }).expect(400);
      const up = (await answer(ops, t.id, r.id, 'forward', { toUserId: admin.userId, note: 'Above my limit' }).expect(200)).body as TicketBody;
      expect(up.approvals[0].currentApprover.id).toBe(admin.userId);
      expect(up.approvals[0].steps.map((s) => s.action)).toEqual(['REQUESTED', 'FORWARDED']);
      await answer(ops, t.id, r.id, 'approve', { reason: 'no longer mine' }).expect(403);
      // The Super Admin can now open the ticket and sends it on to the Director, who cannot send it further.
      expect((await detail(admin, t.id)).approvals[0].forwardTargets.map((p) => p.id)).toEqual([director.userId]);
      await answer(admin, t.id, r.id, 'forward', { toUserId: director.userId, note: 'Over to you' }).expect(200);
      expect((await detail(director, t.id)).approvals[0].forwardTargets).toEqual([]);
      await answer(director, t.id, r.id, 'forward', { toUserId: admin.userId, note: 'back' }).expect(400);
      const final = (await answer(director, t.id, r.id, 'approve', { reason: 'Approved' }).expect(200)).body as TicketBody;
      expect(final.approvals[0].steps.map((s) => s.action)).toEqual(['REQUESTED', 'FORWARDED', 'FORWARDED', 'APPROVED']);
    });

    it('two answers at once to the same request: exactly one wins', async () => {
      const t = await create();
      const r = (await askOk(t.id, ops)).approvals[0];
      const results = await Promise.all([
        answer(ops, t.id, r.id, 'approve', { reason: 'yes' }),
        answer(ops, t.id, r.id, 'reject', { reason: 'no' }),
      ]);
      expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
      const final = (await detail(sam, t.id)).approvals[0];
      expect(['APPROVED', 'REJECTED']).toContain(final.status);
      expect(final.steps).toHaveLength(2);
    });

    it('requests on one ticket are answered independently', async () => {
      const t = await create();
      await askOk(t.id, ops, { description: 'A' });
      const two = await askOk(t.id, ops, { description: 'B' });
      const [a, b] = two.approvals;
      await answer(ops, t.id, a.id, 'approve', { reason: 'ok' }).expect(200);
      const now = await detail(sam, t.id);
      expect(now.approvals.map((x) => x.status)).toEqual(['APPROVED', 'PENDING']);
      await answer(ops, t.id, b.id, 'reject', { reason: 'no' }).expect(200);
    });
  });

  describe('owner actions', () => {
    it('only the owner cancels, with a reason, and only while open', async () => {
      const t = await create();
      const r = (await askOk(t.id, ops)).approvals[0];
      await answer(ops, t.id, r.id, 'cancel', { reason: 'x' }).expect(403);
      await answer(sam, t.id, r.id, 'cancel', {}).expect(400);
      const res = (await answer(sam, t.id, r.id, 'cancel', { reason: 'Not needed' }).expect(200)).body as TicketBody;
      expect(res.approvals[0]).toMatchObject({ status: 'CANCELLED', decisionReason: 'Not needed', canCancel: false });
      await answer(ops, t.id, r.id, 'approve', { reason: 'late' }).expect(409);
      await answer(sam, t.id, r.id, 'cancel', { reason: 'again' }).expect(409);
    });

    it('records a verbal approval without changing the status', async () => {
      const t = await create();
      await tickets(sam).post(`/tickets/${t.id}/approvals/verbal`, { approverId: admin.userId, note: 'x' }).expect(400);
      await tickets(sam).post(`/tickets/${t.id}/approvals/verbal`, { approverId: finance.userId }).expect(400);
      const res = (await tickets(sam).post(`/tickets/${t.id}/approvals/verbal`, { approverId: finance.userId, note: 'Said yes on the call' }).expect(201))
        .body as TicketBody;
      expect(res.status).toBe('OPEN');
      expect(res.approvals[0]).toMatchObject({ status: 'APPROVED', isVerbal: true });
      expect(res.approvals[0].steps.map((s) => s.action)).toEqual(['VERBAL_RECORDED']);
      expect(res.events.map((e) => e.type)).toContain('APPROVAL_VERBAL');
      await tickets(samB).post(`/tickets/${t.id}/approvals/verbal`, { approverId: finance.userId, note: 'x' }).expect(404);
    });
  });

  describe('interaction with other actions', () => {
    it('transfer and escalation are refused while a request is open', async () => {
      const t = await create();
      const r = (await askOk(t.id, ops)).approvals[0];
      const blocked = await tickets(sam).post(`/tickets/${t.id}/transfers`, { toUserId: samB.userId }).expect(409);
      expect((blocked.body as { message: string }).message).toBe('Cancel the open approval request first');
      await tickets(sam).post(`/tickets/${t.id}/transfers`, { toUserId: ops.userId, isEscalation: true }).expect(409);
      const open = await detail(sam, t.id);
      expect(open.allowedActions).not.toContain('transfer');
      expect(open.escalationTargets).toEqual([]);
      await answer(sam, t.id, r.id, 'cancel', { reason: 'changed plan' }).expect(200);
      const free = await detail(sam, t.id);
      expect(free.allowedActions).toContain('transfer');
      expect(free.escalationTargets.length).toBeGreaterThan(0);
    });

    it('resolving cancels every open request', async () => {
      const t = await create();
      await askOk(t.id, ops, { description: 'Part' });
      const two = await askOk(t.id, finance, { description: 'Courier' });
      await answer(ops, t.id, two.approvals[0].id, 'approve', { reason: 'ok' }).expect(200);
      await tickets(sam).post(`/tickets/${t.id}/resolve`, { outcome: 'Done' }).expect(200);
      const done = await detail(sam, t.id);
      expect(done.approvals.map((a) => a.status)).toEqual(['APPROVED', 'CANCELLED']);
      expect(done.approvals[1].decisionReason).toBe('Ticket resolved');
      expect(done.approvals[1].steps.at(-1)?.action).toBe('CANCELLED');
      await ask(sam, t.id, ops.userId).expect(409);
    });

    it('resolve is refused while an escalation is pending', async () => {
      const t = await create();
      const sent = (await tickets(sam).post(`/tickets/${t.id}/transfers`, { toUserId: ops.userId, isEscalation: true, note: 'Help' }).expect(201))
        .body as TicketBody;
      expect(sent.allowedActions).not.toContain('resolve');
      await tickets(sam).post(`/tickets/${t.id}/resolve`, { outcome: 'Done' }).expect(409);
      await ask(sam, t.id, ops.userId).expect(409);
    });
  });

  describe('visibility, lists and counts', () => {
    it('the approver sees and comments on the ticket; other organizations do not', async () => {
      const t = await create();
      await askOk(t.id, finance);
      expect((await detail(finance, t.id)).id).toBe(t.id);
      await tickets(finance).post(`/tickets/${t.id}/comments`, { body: 'Looking at it' }).expect(201);
      await tickets(staffG).get(`/tickets/${t.id}`).expect(404);
      await tickets(managerG).get(`/tickets/${t.id}`).expect(404);
      await tickets(staffG).post(`/tickets/${t.id}/approvals`, { approverId: managerG.userId, description: 'x' }).expect(404);
    });

    it('count, list views and the overview agree', async () => {
      const t = await create();
      const sent = await askOk(t.id, ops, { description: 'Listed', amount: 99.5 });
      const id = sent.approvals[0].id;
      const count = async (s: Session) => ((await tickets(s).get('/approvals/count').expect(200)).body as { count: number }).count;
      const list = async (s: Session, view: string) =>
        (await tickets(s).get(`/approvals?view=${view}`).expect(200)).body as ListBody;
      const before = await count(ops);
      expect(before).toBeGreaterThan(0);
      expect((await list(ops, 'waiting')).items.map((i) => i.id)).toContain(id);
      expect((await list(sam, 'sent')).items.map((i) => i.id)).toContain(id);
      expect((await list(sam, 'waiting')).items.map((i) => i.id)).not.toContain(id);
      expect((await list(ops, 'decided')).items.map((i) => i.id)).not.toContain(id);
      await tickets(ops).get('/approvals?view=nope').expect(400);

      await answer(ops, t.id, id, 'forward', { toUserId: admin.userId, note: 'up' }).expect(200);
      expect(await count(ops)).toBe(before - 1);
      const overview = (await tickets(admin).get('/overview').expect(200)).body as {
        approvalsWaiting: Array<{ requestId: string; amount: number | null; description: string; workingHoursWaited: number }>;
      };
      const row = overview.approvalsWaiting.find((r) => r.requestId === id);
      expect(row).toMatchObject({ description: 'Listed', amount: 99.5 });
      expect(typeof row?.workingHoursWaited).toBe('number');

      await answer(admin, t.id, id, 'approve', { reason: 'ok' }).expect(200);
      expect((await list(admin, 'decided')).items.map((i) => i.id)).toContain(id);
      expect((await list(ops, 'decided')).items.map((i) => i.id)).toContain(id);
      expect((await list(sam, 'decided')).items.map((i) => i.id)).toContain(id);
      expect((await list(admin, 'waiting')).items.map((i) => i.id)).not.toContain(id);
    });
  });
});
