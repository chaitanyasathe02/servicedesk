import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { api, createTestApp, login, Session } from './helpers';

interface OrgBody {
  id: string;
  name: string;
  isParent: boolean;
}
interface TicketBody {
  id: string;
  customerName: string | null;
  customerPhone: string | null;
  number: string;
  status: string;
  organization: { id: string; name: string };
  owner: { id: string };
  type: string;
  machineCode: string | null;
  posIds: string[];
  waitingReason: string | null;
  outcome: string | null;
  resolvedBy: { id: string } | null;
  events: Array<{ type: string }>;
  allowedActions: string[];
}
interface Page<T> {
  items: T[];
  total: number;
}

describe('Tickets: create, view, list, status actions', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let admin: Session;
  let director: Session;
  let staff24: Session;
  let managerG: Session;
  let staffG: Session;
  let ravi: Session;
  let parentOrg: OrgBody;
  let grabbitOrg: OrgBody;

  const body = (extra: Record<string, unknown> = {}) => ({
    title: 'Coin jam',
    description: 'Machine eats coins',
    type: extra.machineCode ? 'MACHINE' : 'GENERAL',
    ...extra,
  });
  const create = async (session: Session, extra: Record<string, unknown> = {}): Promise<TicketBody> =>
    (await api(app, session).post('/tickets', body(extra)).expect(201)).body as TicketBody;
  const ids = async (session: Session, path: string): Promise<string[]> =>
    ((await api(app, session).get(path).expect(200)).body as Page<{ id: string }>).items.map((t) => t.id);

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    staff24 = await login(app, 'staff@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    ravi = await login(app, 'ravi.refiller@example.com');
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as Page<OrgBody>;
    parentOrg = orgs.items.find((o) => o.isParent) as OrgBody;
    grabbitOrg = orgs.items.find((o) => o.name === 'Grabbit Demo') as OrgBody;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('types and POS IDs', () => {
    it('a machine issue needs a machine code; a general query does not', async () => {
      await api(app, staff24).post('/tickets', { title: 'Display dead', description: 'Blank', type: 'MACHINE' }).expect(400);
      const general = await create(staff24, { type: 'GENERAL' });
      expect(general.type).toBe('GENERAL');
      expect(general.machineCode).toBeNull();
      const machine = await create(staff24, { machineCode: '30089' });
      expect(machine.type).toBe('MACHINE');
    });

    it('a missing or invalid type is rejected', async () => {
      await api(app, staff24).post('/tickets', { title: 'No type', description: 'x' }).expect(400);
      await api(app, staff24).post('/tickets', { title: 'Bad type', description: 'x', type: 'OTHER' }).expect(400);
    });

    it('stores POS IDs trimmed and de-duplicated, and returns them on detail and list', async () => {
      const ticket = await create(staff24, { posIds: [' POS-X1 ', 'pos-x1', 'POS_X2'] });
      expect(ticket.posIds).toEqual(['POS-X1', 'POS_X2']);
      const rows = ((await api(app, staff24).get('/tickets?view=mine&pageSize=100').expect(200)).body as Page<TicketBody>).items;
      expect(rows.find((t) => t.id === ticket.id)?.posIds).toEqual(['POS-X1', 'POS_X2']);
    });

    it('rejects more than 10 POS IDs and bad characters', async () => {
      const eleven = Array.from({ length: 11 }, (_, i) => `POS-${i}`);
      await api(app, staff24).post('/tickets', body({ posIds: eleven })).expect(400);
      await api(app, staff24).post('/tickets', body({ posIds: ['POS 1'] })).expect(400);
      await api(app, staff24).post('/tickets', body({ posIds: ['POS%1'] })).expect(400);
      await api(app, staff24).post('/tickets', body({ posIds: ['a'.repeat(65)] })).expect(400);
    });

    it('search finds a ticket by POS ID and by machine code; the type filter works', async () => {
      const withPos = await create(staff24, { posIds: ['ZZPOS-777'] });
      const machine = await create(staff24, { machineCode: '30090' });
      expect(await ids(staff24, '/tickets?view=all&search=ZZPOS-777')).toEqual([withPos.id]);
      expect(await ids(staff24, '/tickets?view=all&search=zzpos')).toEqual([withPos.id]);
      expect(await ids(staff24, '/tickets?view=all&search=30090&pageSize=100')).toContain(machine.id);
      const machines = await ids(staff24, '/tickets?view=all&type=MACHINE&pageSize=100');
      expect(machines).toContain(machine.id);
      expect(machines).not.toContain(withPos.id);
      await api(app, staff24).get('/tickets?view=all&type=BOGUS').expect(400);
    });

    it('a user from another organization cannot find a ticket by POS ID', async () => {
      const mine = await create(staff24, { posIds: ['SECRET-POS-1'] });
      expect(await ids(staffG, '/tickets?view=all&search=SECRET-POS-1')).toEqual([]);
      await api(app, staffG).get(`/tickets/${mine.id}`).expect(404);
    });
  });

  describe('create', () => {
    it('staff creates a ticket they own, status OPEN, one CREATED event', async () => {
      const ticket = await create(staff24);
      expect(ticket.number).toMatch(/^SD-\d{6}$/);
      expect(ticket.owner.id).toBe(staff24.userId);
      expect(ticket.status).toBe('OPEN');
      expect(ticket.organization.id).toBe(parentOrg.id);
      expect(ticket.events.map((e) => e.type)).toEqual(['CREATED']);
      expect(JSON.stringify(ticket)).not.toMatch(/passwordHash|password_hash/);
    });

    it('the Director cannot create tickets', async () => {
      await api(app, director).post('/tickets', body()).expect(403);
    });

    it('rejects an empty title and an unknown machine', async () => {
      await api(app, staff24).post('/tickets', body({ title: '   ' })).expect(400);
      await api(app, staff24).post('/tickets', body({ machineCode: '99999' })).expect(400);
    });

    it('rejects a phone with letters or too few digits, a name with digits, a bad machine code', async () => {
      await api(app, staff24).post('/tickets', body({ customerPhone: '98200abcde' })).expect(400);
      await api(app, staff24).post('/tickets', body({ customerPhone: '12345' })).expect(400);
      await api(app, staff24).post('/tickets', body({ customerName: 'R2D2' })).expect(400);
      await api(app, staff24).post('/tickets', body({ machineCode: '300 89' })).expect(400);
      await api(app, staff24).post('/tickets', body({ title: 'Line one\nline two' })).expect(400);
    });

    it('accepts a formatted phone and stores it without spaces or hyphens', async () => {
      const ticket = await create(staff24, { customerPhone: '+91 98200-12345', customerName: "Anil D'Souza" });
      expect(ticket.customerPhone).toBe('+919820012345');
      expect(ticket.customerName).toBe("Anil D'Souza");
    });

    it('rejects a machine from another organization', async () => {
      await api(app, staff24).post('/tickets', body({ machineCode: '40001' })).expect(400);
    });

    it('a refiller may use an assigned machine or none, not an unassigned one', async () => {
      await create(ravi, { machineCode: '30089' });
      await create(ravi);
      await api(app, ravi).post('/tickets', body({ machineCode: '30091' })).expect(403);
    });

    it('Super Admin must choose an organization; the ticket belongs to it', async () => {
      await api(app, admin).post('/tickets', body()).expect(400);
      await api(app, admin).post('/tickets', body({ organizationId: randomUUID() })).expect(404);
      const ticket = await create(admin, { organizationId: grabbitOrg.id });
      expect(ticket.organization.id).toBe(grabbitOrg.id);
    });

    it('other users cannot create in another organization', async () => {
      await api(app, staffG).post('/tickets', body({ organizationId: parentOrg.id })).expect(403);
    });

    it('10 parallel creates give 10 distinct consecutive numbers', async () => {
      const results = await Promise.all(Array.from({ length: 10 }, () => create(staff24)));
      const numbers = results.map((t) => Number(t.number.slice(3))).sort((a, b) => a - b);
      expect(new Set(numbers).size).toBe(10);
      expect(numbers[9] - numbers[0]).toBe(9);
    });
  });

  describe('visibility', () => {
    it('another organization gets 404 and does not list the ticket', async () => {
      const ticket = await create(staff24);
      await api(app, staffG).get(`/tickets/${ticket.id}`).expect(404);
      await api(app, managerG).get(`/tickets/${ticket.id}`).expect(404);
      expect(await ids(managerG, '/tickets?view=all&pageSize=100')).not.toContain(ticket.id);
    });

    it('in a client company, staff and the manager see each other\'s tickets (decided 2026-12-14)', async () => {
      const ticket = await create(staffG);
      const managerTicket = await create(managerG);
      await api(app, staffG).get(`/tickets/${managerTicket.id}`).expect(200);
      expect(await ids(staffG, '/tickets?view=all&pageSize=100')).toContain(managerTicket.id);
      await api(app, managerG).get(`/tickets/${ticket.id}`).expect(200);
      expect(await ids(managerG, '/tickets?view=all')).toContain(ticket.id);
    });

    it('Super Admin (with organizationId) and Director see tickets', async () => {
      const ticket = await create(staffG);
      expect(await ids(admin, `/tickets?view=all&organizationId=${grabbitOrg.id}&pageSize=100`)).toContain(ticket.id);
      await api(app, admin).get('/tickets?view=all').expect(400);
      await api(app, director).get(`/tickets/${ticket.id}`).expect(200);
      expect(await ids(director, `/tickets?view=all&organizationId=${grabbitOrg.id}&pageSize=100`)).toContain(
        ticket.id,
      );
    });

    it('asking for another organization in a list is 403 for non-masters', async () => {
      await api(app, staffG).get(`/tickets?view=all&organizationId=${parentOrg.id}`).expect(403);
    });

    it('a refiller sees tickets on assigned machines only', async () => {
      const assigned = await create(staff24, { machineCode: '30089' });
      const unassigned = await create(staff24, { machineCode: '30091' });
      await api(app, ravi).get(`/tickets/${assigned.id}`).expect(200);
      await api(app, ravi).get(`/tickets/${unassigned.id}`).expect(404);
      const listed = await ids(ravi, '/tickets?view=all&pageSize=100');
      expect(listed).toContain(assigned.id);
      expect(listed).not.toContain(unassigned.id);
    });

    it('the see-all setting (24buy7 only) is read from the database', async () => {
      const managerTicket = await create(admin, { organizationId: parentOrg.id });
      await api(app, staff24).get(`/tickets/${managerTicket.id}`).expect(404);
      const original = (await dataSource.query(
        "SELECT value FROM app_settings WHERE `key` = 'see_all_tickets_roles'",
      )) as Array<{ value: unknown }>;
      const originalJson = typeof original[0].value === 'string' ? original[0].value : JSON.stringify(original[0].value);
      try {
        await dataSource.query("UPDATE app_settings SET value = ? WHERE `key` = 'see_all_tickets_roles'", [
          JSON.stringify(['DIRECTOR', 'ADMIN', 'MANAGER', 'STAFF', 'BOGUS']),
        ]);
        await api(app, staff24).get(`/tickets/${managerTicket.id}`).expect(200);
      } finally {
        await dataSource.query("UPDATE app_settings SET value = ? WHERE `key` = 'see_all_tickets_roles'", [
          originalJson,
        ]);
      }
      await api(app, staff24).get(`/tickets/${managerTicket.id}`).expect(404);
    });

    it('lists filter by view=mine, status and search', async () => {
      const ticket = await create(staffG, { title: 'Unique 50%_x title' });
      expect(await ids(staffG, '/tickets?view=mine&pageSize=100')).toContain(ticket.id);
      expect(await ids(managerG, '/tickets?view=mine&pageSize=100')).not.toContain(ticket.id);
      expect(await ids(staffG, '/tickets?view=mine&search=50%25_x')).toEqual([ticket.id]);
      expect(await ids(staffG, '/tickets?view=mine&search=50%25_y')).toEqual([]);
      expect(await ids(staffG, `/tickets?view=mine&search=${ticket.number}`)).toEqual([ticket.id]);
      expect(await ids(staffG, '/tickets?view=mine&status=RESOLVED&pageSize=100')).not.toContain(ticket.id);
      await api(app, staffG).get('/tickets?view=bogus').expect(400);
    });

    it('search matches every word in any order, and respects organization scope', async () => {
      const ticket = await create(staffG, { title: 'UI smoke test wordsearch' });
      const other = await create(staff24, { title: 'UI smoke test wordsearch' });
      const search = async (term: string): Promise<string[]> =>
        ids(admin, `/tickets?view=all&organizationId=${grabbitOrg.id}&pageSize=100&search=${encodeURIComponent(term)}`);
      const found = await search('wordsearch ui TEST smoke');
      expect(found).toContain(ticket.id);
      expect(found).not.toContain(other.id);
      expect(await search('wordsearch ui test missingword')).toEqual([]);
      expect(await search('wordsearch   smoke smoke')).toEqual(expect.arrayContaining([ticket.id]));
      const partialNumber = ticket.number.slice(-4);
      expect(await ids(staffG, `/tickets?view=mine&search=${partialNumber}%20smoke`)).toContain(ticket.id);
      const own = await ids(staffG, '/tickets?view=mine&pageSize=100&search=ui%20test%20smoke');
      expect(own).toContain(ticket.id);
      expect(own).not.toContain(other.id);
      expect(await ids(staffG, '/tickets?view=all&search=wordsearch%20smoke&pageSize=100')).not.toContain(other.id);
    });
  });

  describe('status actions', () => {
    it('a non-owner who can see the ticket gets 403', async () => {
      const ticket = await create(staffG);
      await api(app, managerG).get(`/tickets/${ticket.id}`).expect(200);
      await api(app, managerG).post(`/tickets/${ticket.id}/start`).expect(403);
      await api(app, staffG).post(`/tickets/${ticket.id}/start`).expect(200);
    });

    it('an invisible ticket gives 404 on actions', async () => {
      const ticket = await create(staff24);
      await api(app, staffG).post(`/tickets/${ticket.id}/start`).expect(404);
    });

    it('owner goes start, wait, resume, resolve with matching events and actions', async () => {
      const ticket = await create(staff24);
      const url = `/tickets/${ticket.id}`;
      expect(ticket.allowedActions).toEqual(['start', 'resolve', 'transfer', 'comment']);

      const started = (await api(app, staff24).post(`${url}/start`).expect(200)).body as TicketBody;
      expect(started.status).toBe('IN_PROGRESS');
      expect(started.allowedActions).toEqual(['wait', 'resolve', 'transfer', 'comment']);
      await api(app, staff24).post(`${url}/start`).expect(409);
      await api(app, staff24).post(`${url}/wait`, {}).expect(400);

      const waiting = (
        await api(app, staff24).post(`${url}/wait`, { reason: 'PART', note: ' need a coin acceptor ' }).expect(200)
      ).body as TicketBody;
      expect(waiting.status).toBe('WAITING');
      expect(waiting.waitingReason).toBe('PART');
      expect(waiting.allowedActions).toEqual(['resume', 'resolve', 'transfer', 'comment']);

      const resumed = (await api(app, staff24).post(`${url}/resume`).expect(200)).body as TicketBody;
      expect(resumed.status).toBe('IN_PROGRESS');
      expect(resumed.waitingReason).toBeNull();

      await api(app, staff24).post(`${url}/resolve`, {}).expect(400);
      const resolved = (
        await api(app, staff24).post(`${url}/resolve`, { outcome: 'Replaced the coin acceptor' }).expect(200)
      ).body as TicketBody;
      expect(resolved.status).toBe('RESOLVED');
      expect(resolved.outcome).toBe('Replaced the coin acceptor');
      expect(resolved.resolvedBy?.id).toBe(staff24.userId);
      expect(resolved.allowedActions).toEqual(['reopen', 'comment']);
      expect(resolved.events.map((e) => e.type)).toEqual(['CREATED', 'STARTED', 'WAITING', 'RESUMED', 'RESOLVED']);
      await api(app, staff24).post(`${url}/resolve`, { outcome: 'again' }).expect(409);
    });

    it('cannot resolve while a transfer is pending', async () => {
      const ticket = await create(staff24);
      await dataSource.query(
        'INSERT INTO ticket_transfers (id, ticket_id, from_user_id, to_user_id, is_escalation, status) VALUES (?, ?, ?, ?, 0, ?)',
        [randomUUID(), ticket.id, staff24.userId, admin.userId, 'PENDING'],
      );
      const res = await api(app, staff24).post(`/tickets/${ticket.id}/resolve`, { outcome: 'done' }).expect(409);
      expect((res.body as { message: string }).message).toBe('A transfer is pending');
      const detail = (await api(app, staff24).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
      expect(detail.allowedActions).toEqual(['start', 'withdraw', 'comment']);
    });
  });
});
