import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { api, createTestApp, login, Session } from './helpers';

interface TicketBody {
  id: string;
  allowedActions: string[];
}

describe('Refillers can only raise tickets and comment', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let refillerGrabbit: Session;
  let refiller24: Session;
  let staffG: Session;

  const create = async (session: Session): Promise<TicketBody> =>
    (await api(app, session).post('/tickets', { title: 'Coil empty', description: 'Refill needed', type: 'GENERAL' }).expect(201))
      .body as TicketBody;

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    refillerGrabbit = await login(app, 'ravi.refiller+1@example.com');
    refiller24 = await login(app, 'ravi.refiller@example.com');
    staffG = await login(app, 'staff@grabbit.test');
  });

  afterAll(async () => {
    await app.close();
  });

  it('a refiller who owns an open ticket gets 403 on every owner action and only sees comment', async () => {
    const ticket = await create(refillerGrabbit);
    expect(ticket.allowedActions).toEqual(['comment']);
    const target = (await login(app, 'manager@grabbit.test')).userId;
    const path = `/tickets/${ticket.id}`;
    const client = api(app, refillerGrabbit);
    await client.post(`${path}/start`).expect(403);
    await client.post(`${path}/wait`, { reason: 'PART' }).expect(403);
    await client.post(`${path}/resume`).expect(403);
    await client.post(`${path}/resolve`, { outcome: 'done' }).expect(403);
    await client.post(`${path}/transfers`, { toUserId: target }).expect(403);
    await client.post(`${path}/transfers`, { toUserId: target, isEscalation: true }).expect(403);
    await client.post(`${path}/comments`, { body: 'Still empty' }).expect(201);
  });

  it('a refiller cannot reopen a resolved ticket they resolved on paper', async () => {
    const ticket = await create(refillerGrabbit);
    await dataSource.query(
      "UPDATE tickets SET status = 'RESOLVED', outcome = 'x', resolved_by_id = owner_id, resolved_at = NOW(6) WHERE id = ?",
      [ticket.id],
    );
    await api(app, refillerGrabbit).post(`/tickets/${ticket.id}/reopen`, { reason: 'Again' }).expect(403);
    const detail = (await api(app, refillerGrabbit).get(`/tickets/${ticket.id}`).expect(200)).body as TicketBody;
    expect(detail.allowedActions).toEqual(['comment']);
  });

  it('a 24buy7 refiller ticket waiting for Customer Support only allows comment too', async () => {
    const ticket = await create(refiller24);
    expect(ticket.allowedActions).toEqual(['comment']);
    await api(app, refiller24).post(`/tickets/${ticket.id}/start`).expect(403);
  });

  it('other users still act normally', async () => {
    const ticket = (await api(app, staffG)
      .post('/tickets', { title: 'Price list', description: 'Update', type: 'GENERAL' })
      .expect(201)).body as TicketBody;
    await api(app, staffG).post(`/tickets/${ticket.id}/start`).expect(200);
  });
});
