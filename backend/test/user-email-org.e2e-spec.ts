import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { api, createTestApp, login, Session, TEST_PASSWORD } from './helpers';

interface OrgPage {
  items: Array<{ id: string; name: string; isParent: boolean }>;
}
interface UserBody {
  id: string;
  email: string;
  role: string;
  organization: { id: string };
  isCustomerSupport: boolean;
  approverTitle: string | null;
}

const NEW_PASSWORD = 'NewPassw0rd!';

// Only the Director and a Super Admin change a user's email (their login) or organization (their scope).
describe('Changing a user email or organization', () => {
  let app: INestApplication;
  let admin: Session;
  let director: Session;
  let managerG: Session;
  let parentId: string;
  let grabbitId: string;
  let otherOrgId: string;
  let run = 0;

  // Each test gets its own fresh user, so tests do not depend on each other or on other suites.
  async function freshUser(role: string, organizationId: string, extra: Record<string, unknown> = {}): Promise<UserBody> {
    run += 1;
    const res = await api(app, admin)
      .post('/users', {
        email: `move.${Date.now()}.${run}@example.com`,
        password: TEST_PASSWORD,
        fullName: 'Move Tester',
        role,
        organizationId,
        ...extra,
      })
      .expect(201);
    return res.body as UserBody;
  }

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as OrgPage;
    parentId = orgs.items.find((o) => o.isParent)!.id;
    grabbitId = orgs.items.find((o) => o.name === 'Grabbit Demo')!.id;
    otherOrgId = orgs.items.find((o) => !o.isParent && o.name !== 'Grabbit Demo')!.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('changing an email needs a new password', async () => {
    const user = await freshUser('STAFF', grabbitId);
    const res = await api(app, director).patch(`/users/${user.id}`, { email: `np.${user.email}` }).expect(400);
    expect(JSON.stringify(res.body)).toContain('Set a new password when changing the email');
    // Nothing changed: the old login still works.
    await login(app, user.email);
  });

  it('the Director and a Super Admin can change an email; the user is signed out and the old login stops working', async () => {
    const user = await freshUser('STAFF', grabbitId);
    const session = await login(app, user.email);
    await api(app, session).get('/auth/me').expect(200);
    const byDirector = `dir.${user.email}`;
    const res = await api(app, director)
      .patch(`/users/${user.id}`, { email: byDirector, password: NEW_PASSWORD })
      .expect(200);
    expect((res.body as UserBody).email).toBe(byDirector);

    // The open session ends at once: its access token and its refresh token are both refused.
    await api(app, session).get('/auth/me').expect(401);
    await request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', session.cookie).expect(401);
    // Old email with old or new password, and new email with the old password, all fail.
    for (const [email, password] of [
      [user.email, TEST_PASSWORD],
      [user.email, NEW_PASSWORD],
      [byDirector, TEST_PASSWORD],
    ]) {
      await request(app.getHttpServer()).post('/api/auth/login').send({ email, password }).expect(401);
    }
    const fresh = await login(app, byDirector, NEW_PASSWORD);
    await api(app, fresh).get('/auth/me').expect(200);

    await api(app, admin)
      .patch(`/users/${user.id}`, { email: `adm.${user.email}`, password: TEST_PASSWORD })
      .expect(200);
    await api(app, fresh).get('/auth/me').expect(401);
  });

  it('a password reset or a move by someone else also ends the open session at once', async () => {
    const user = await freshUser('STAFF', grabbitId);
    const first = await login(app, user.email);
    await api(app, admin).patch(`/users/${user.id}`, { password: NEW_PASSWORD }).expect(200);
    await api(app, first).get('/auth/me').expect(401);

    const second = await login(app, user.email, NEW_PASSWORD);
    await api(app, admin).patch(`/users/${user.id}`, { organizationId: otherOrgId }).expect(200);
    await api(app, second).get('/auth/me').expect(401);
    await login(app, user.email, NEW_PASSWORD);
  });

  it('an email already in use is refused', async () => {
    const user = await freshUser('STAFF', grabbitId);
    const res = await api(app, admin)
      .patch(`/users/${user.id}`, { email: 'staff@grabbit.test', password: NEW_PASSWORD })
      .expect(409);
    expect(JSON.stringify(res.body)).toContain('Email already in use');
    await api(app, admin).patch(`/users/${user.id}`, { email: 'not-an-email', password: NEW_PASSWORD }).expect(400);
  });

  it('a client admin cannot change an email or organization, even in their own organization', async () => {
    const user = await freshUser('STAFF', grabbitId);
    await api(app, managerG)
      .patch(`/users/${user.id}`, { email: `x.${user.email}`, password: NEW_PASSWORD })
      .expect(403);
    await api(app, managerG).patch(`/users/${user.id}`, { organizationId: otherOrgId }).expect(403);
    await api(app, managerG).patch(`/users/${user.id}`, { fullName: 'Still Allowed' }).expect(200);
  });

  it('nobody changes their own email or organization, and Director accounts stay out of reach', async () => {
    await api(app, admin)
      .patch(`/users/${admin.userId}`, { email: 'boss@example.com', password: NEW_PASSWORD })
      .expect(403);
    await api(app, director).patch(`/users/${director.userId}`, { organizationId: grabbitId }).expect(403);
    await api(app, admin)
      .patch(`/users/${director.userId}`, { email: 'x@example.com', password: NEW_PASSWORD })
      .expect(403);
  });

  it('moves a user to another organization; the move takes effect at once', async () => {
    const user = await freshUser('STAFF', grabbitId);
    const res = await api(app, director).patch(`/users/${user.id}`, { organizationId: otherOrgId }).expect(200);
    expect((res.body as UserBody).organization.id).toBe(otherOrgId);

    // The Grabbit manager can no longer see them; after signing in again the user belongs to the new organization.
    await api(app, managerG).get(`/users/${user.id}`).expect(404);
    const session = await login(app, user.email);
    const me = await api(app, session).get('/auth/me').expect(200);
    expect((me.body as UserBody).organization.id).toBe(otherOrgId);
    await api(app, admin).patch(`/users/${user.id}`, { organizationId: grabbitId }).expect(200);
  });

  it('a move is blocked while the user owns open tickets, and lists them', async () => {
    const user = await freshUser('STAFF', grabbitId);
    const session = await login(app, user.email);
    const ticket = (
      await api(app, session)
        .post('/tickets', { title: 'Coin jam', description: 'Stuck', type: 'GENERAL' })
        .expect(201)
    ).body as { number: string };
    const res = await api(app, director).patch(`/users/${user.id}`, { organizationId: otherOrgId }).expect(409);
    expect(JSON.stringify(res.body)).toContain(ticket.number);
    const after = (await api(app, director).get(`/users/${user.id}`).expect(200)).body as UserBody;
    expect(after.organization.id).toBe(grabbitId);
  });

  it('leaving 24buy7 clears the Customer Support duty and the approver title', async () => {
    const user = await freshUser('STAFF', parentId, { isCustomerSupport: true, approverTitle: 'FINANCE_HEAD' });
    const res = await api(app, admin).patch(`/users/${user.id}`, { organizationId: grabbitId }).expect(200);
    const body = res.body as UserBody;
    expect(body.isCustomerSupport).toBe(false);
    expect(body.approverTitle).toBeNull();
  });

  it('only the Director can turn someone into a Super Admin by moving them into 24buy7 as ADMIN', async () => {
    const user = await freshUser('ADMIN', grabbitId);
    await api(app, admin).patch(`/users/${user.id}`, { organizationId: parentId }).expect(403);
    await api(app, director).patch(`/users/${user.id}`, { organizationId: parentId }).expect(200);
    // Now a Super Admin: only the Director can move them back out.
    await api(app, admin).patch(`/users/${user.id}`, { organizationId: grabbitId }).expect(403);
    await api(app, director).patch(`/users/${user.id}`, { organizationId: grabbitId }).expect(200);
  });

  it('an unknown organization is a 404', async () => {
    const user = await freshUser('STAFF', grabbitId);
    await api(app, admin)
      .patch(`/users/${user.id}`, { organizationId: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
  });
});
