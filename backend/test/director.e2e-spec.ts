import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { api, createTestApp, login, Session, TEST_PASSWORD } from './helpers';

interface OrgPage {
  items: Array<{ id: string; name: string; isParent: boolean }>;
}
interface UserPage {
  items: Array<{ id: string; email: string; role: string }>;
}

// Only the Director grants or manages 24buy7 (parent) Admin access; nobody creates Directors in the app.
describe('Director controls Super Admin access', () => {
  let app: INestApplication;
  let admin: Session;
  let director: Session;
  let staff24: Session;
  let managerG: Session;
  let staffG: Session;
  let parentId: string;
  let grabbitId: string;
  let directorId: string;

  const newUser = (suffix: string, role: string, organizationId: string) => ({
    email: `dir.${suffix}@example.com`,
    password: TEST_PASSWORD,
    fullName: `Dir ${suffix.replace(/[^a-z-]/gi, '')}`,
    role,
    organizationId,
  });

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    staff24 = await login(app, 'staff@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    directorId = director.userId;
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as OrgPage;
    parentId = orgs.items.find((o) => o.isParent)!.id;
    grabbitId = orgs.items.find((o) => o.name === 'Grabbit Demo')!.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('only the Director can create a Super Admin', async () => {
    await api(app, admin).post('/users', newUser('a1', 'ADMIN', parentId)).expect(403);
    await api(app, managerG).post('/users', newUser('a2', 'ADMIN', parentId)).expect(403);
    const res = await api(app, director).post('/users', newUser('a3', 'ADMIN', parentId)).expect(201);
    expect(res.body.role).toBe('ADMIN');
  });

  it('nobody can create a Director in the app', async () => {
    await api(app, director).post('/users', newUser('d1', 'DIRECTOR', parentId)).expect(403);
    await api(app, admin).post('/users', newUser('d2', 'DIRECTOR', parentId)).expect(403);
    await api(app, admin).post('/users', newUser('d3', 'DIRECTOR', grabbitId)).expect(403);
  });

  it('the Director creates only Super Admins but edits anyone; the Super Admin keeps all other powers', async () => {
    await api(app, director).post('/users', newUser('s1', 'STAFF', parentId)).expect(403);
    await api(app, director).post('/users', newUser('g1', 'ADMIN', grabbitId)).expect(403);
    await api(app, director).patch(`/users/${staff24.userId}`, { fullName: 'Sam Edited' }).expect(200);
    await api(app, director).patch(`/users/${staffG.userId}`, { role: 'MANAGER' }).expect(200);
    await api(app, director).patch(`/users/${staffG.userId}`, { role: 'STAFF' }).expect(200);
    await api(app, director).patch(`/users/${staff24.userId}`, { fullName: 'Sam Staff' }).expect(200);
    await api(app, admin).post('/users', newUser('s2', 'STAFF', parentId)).expect(201);
    await api(app, admin).post('/users', newUser('g2', 'ADMIN', grabbitId)).expect(201);
  });

  it('only the Director can promote to, edit, deactivate or demote a Super Admin', async () => {
    await api(app, admin).patch(`/users/${staff24.userId}`, { role: 'ADMIN' }).expect(403);
    await api(app, director).patch(`/users/${staff24.userId}`, { role: 'ADMIN' }).expect(200);

    // staff24 is now a Super Admin: another Admin cannot touch them.
    await api(app, admin).patch(`/users/${staff24.userId}`, { fullName: 'Changed' }).expect(403);
    await api(app, admin).patch(`/users/${staff24.userId}`, { isActive: false }).expect(403);
    await api(app, admin).patch(`/users/${staff24.userId}`, { password: 'Another1pass' }).expect(403);

    await api(app, director).patch(`/users/${staff24.userId}`, { role: 'STAFF' }).expect(200);
    await api(app, admin).patch(`/users/${staff24.userId}`, { fullName: 'Sam Staff' }).expect(200);
  });

  it('a Super Admin cannot edit the Director; the Director manages Super Admins', async () => {
    await api(app, admin).patch(`/users/${directorId}`, { fullName: 'X' }).expect(403);
    await api(app, director).patch(`/users/${admin.userId}`, { isActive: false }).expect(200);
    await api(app, director).patch(`/users/${admin.userId}`, { isActive: true }).expect(200);
    admin = await login(app, 'admin@24buy7.test');
  });

  it('everyone may change their own name and password, never their own role or status', async () => {
    await api(app, staff24).patch(`/users/${staff24.userId}`, { fullName: 'Sam S.' }).expect(200);
    await api(app, staff24).patch(`/users/${staff24.userId}`, { role: 'ADMIN' }).expect(403);
    await api(app, director).patch(`/users/${directorId}`, { fullName: 'Dev D.' }).expect(200);
    await api(app, director).patch(`/users/${directorId}`, { role: 'ADMIN' }).expect(403);
    await api(app, admin).patch(`/users/${admin.userId}`, { isActive: false }).expect(400);
    await api(app, managerG).patch(`/users/${managerG.userId}`, { role: 'ADMIN' }).expect(403);
  });

  it('changing your own password needs the correct current password', async () => {
    const self = `/users/${staffG.userId}`;
    const session = staffG;
    await api(app, session).patch(self, { password: 'BrandNew1pass' }).expect(400);
    await api(app, session).patch(self, { password: 'BrandNew1pass', currentPassword: 'wrong-one' }).expect(400);
    // The failed attempts changed nothing: the old password still works.
    await login(app, 'staff@grabbit.test', TEST_PASSWORD);

    await api(app, session)
      .patch(self, { password: 'BrandNew1pass', currentPassword: TEST_PASSWORD })
      .expect(200);
    await login(app, 'staff@grabbit.test', 'BrandNew1pass');
    // The old session's refresh token was revoked.
    await request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', session.cookie).expect(401);
  });

  it('an admin resetting someone else\'s password does not need theirs', async () => {
    const target = await login(app, 'staff@grabbit.test', 'BrandNew1pass');
    await api(app, managerG).patch(`/users/${target.userId}`, { password: TEST_PASSWORD }).expect(200);
    await login(app, 'staff@grabbit.test', TEST_PASSWORD);
  });

  it('a client org Admin still cannot reach 24buy7 users', async () => {
    const list = (await api(app, managerG).get('/users').expect(200)).body as UserPage;
    expect(list.items.every((u) => !u.email.endsWith('@24buy7.test'))).toBe(true);
    await api(app, managerG).get(`/users?organizationId=${parentId}`).expect(403);
    await api(app, managerG).patch(`/users/${staff24.userId}`, { fullName: 'X' }).expect(404);
  });
});
