import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { api, createTestApp, login, Session, TEST_PASSWORD } from './helpers';

interface OrgSummary {
  id: string;
  name: string;
  isParent: boolean;
  mainAdmin: { email: string; role: string } | null;
}
interface Page<T> {
  items: T[];
  total: number;
}

// A Super Admin creates a client organization together with its first admin, in one transaction.
describe('Creating an organization with its first admin', () => {
  let app: INestApplication;
  let admin: Session;
  let director: Session;
  let managerG: Session;
  let run = 0;

  // Unique names and emails per call, so reruns on the same test database do not collide.
  function newOrg(overrides: { name?: string; email?: string } = {}) {
    run += 1;
    const tag = `${Date.now()}${run}`;
    return {
      name: overrides.name ?? `Org ${tag}`,
      firstAdmin: {
        fullName: 'First Admin',
        email: overrides.email ?? `first.${tag}@example.com`,
        password: TEST_PASSWORD,
      },
    };
  }

  async function orgCount(name: string): Promise<number> {
    const res = await api(app, admin).get(`/organizations?search=${encodeURIComponent(name)}`).expect(200);
    return (res.body as Page<OrgSummary>).items.filter((o) => o.name === name).length;
  }

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates the organization and its admin; the admin can log in and is scoped to it', async () => {
    const body = newOrg();
    const res = await api(app, admin).post('/organizations', body).expect(201);
    const org = res.body as OrgSummary;
    expect(org.name).toBe(body.name);
    expect(org.isParent).toBe(false);
    expect(org.mainAdmin).toMatchObject({ email: body.firstAdmin.email, role: 'ADMIN' });

    const newAdmin = await login(app, body.firstAdmin.email);
    const me = await api(app, newAdmin).get('/auth/me').expect(200);
    expect(me.body.organization.id).toBe(org.id);
    // The new admin sees only their own organization.
    const orgs = (await api(app, newAdmin).get('/organizations').expect(200)).body as Page<OrgSummary>;
    expect(orgs.items.map((o) => o.id)).toEqual([org.id]);
  });

  it('only the Super Admin can do it', async () => {
    await api(app, director).post('/organizations', newOrg()).expect(403);
    await api(app, managerG).post('/organizations', newOrg()).expect(403);
  });

  it('the first admin is required and validated', async () => {
    await api(app, admin).post('/organizations', { name: `No Admin ${Date.now()}` }).expect(400);
    const bad = newOrg();
    await api(app, admin)
      .post('/organizations', { ...bad, firstAdmin: { ...bad.firstAdmin, email: 'nope' } })
      .expect(400);
    await api(app, admin)
      .post('/organizations', { ...bad, firstAdmin: { ...bad.firstAdmin, password: 'short' } })
      .expect(400);
    await api(app, admin)
      .post('/organizations', { ...bad, firstAdmin: { ...bad.firstAdmin, role: 'STAFF' } })
      .expect(400); // the role is always ADMIN; extra fields are refused
  });

  it('a duplicate name is refused, ignoring case', async () => {
    const first = newOrg();
    await api(app, admin).post('/organizations', first).expect(201);
    const res = await api(app, admin)
      .post('/organizations', newOrg({ name: first.name.toUpperCase() }))
      .expect(409);
    expect(JSON.stringify(res.body)).toContain('already exists');
  });

  it('a used email is refused and nothing is created', async () => {
    const body = newOrg({ email: 'staff@grabbit.test' });
    const res = await api(app, admin).post('/organizations', body).expect(409);
    expect(JSON.stringify(res.body)).toContain('Email already in use');
    expect(await orgCount(body.name)).toBe(0);
    // The existing account is untouched.
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'staff@grabbit.test', password: TEST_PASSWORD })
      .expect(200);
  });
});
