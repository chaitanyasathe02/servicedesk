import { INestApplication } from '@nestjs/common';
import { api, createTestApp, login, Session } from './helpers';

interface UserBody {
  id: string;
  approverTitle: string | null;
  role: string;
}
interface ApproverBody {
  id: string;
  fullName: string;
  approverTitle: string;
}

describe('Approvers', () => {
  let app: INestApplication;
  let admin: Session;
  let director: Session;
  let staff24: Session;
  let ops: Session;
  let managerG: Session;
  let staffG: Session;
  let refiller: Session;
  let parentOrgId: string;

  const setTitle = (by: Session, userId: string, approverTitle: string | null) =>
    api(app, by).patch(`/users/${userId}`, { approverTitle });
  const approverList = async (by: Session): Promise<ApproverBody[]> =>
    (await api(app, by).get('/approvers').expect(200)).body as ApproverBody[];
  const createParentStaff = async (email: string, extra: object = {}): Promise<UserBody> =>
    (
      await api(app, admin)
        .post('/users', {
          email,
          password: 'TestPassw0rd!',
          fullName: 'Temp Person',
          role: 'STAFF',
          organizationId: parentOrgId,
          ...extra,
        })
        .expect(201)
    ).body as UserBody;

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    staff24 = await login(app, 'staff@24buy7.test');
    ops = await login(app, 'ops@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    refiller = await login(app, 'ravi.refiller@example.com');
    const orgs = (await api(app, admin).get('/organizations?pageSize=100').expect(200)).body as {
      items: Array<{ id: string; isParent: boolean }>;
    };
    parentOrgId = (orgs.items.find((o) => o.isParent) as { id: string }).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets a Super Admin set and clear a title on 24buy7 staff', async () => {
    const set = await setTitle(admin, staff24.userId, 'FINANCE_HEAD').expect(200);
    expect((set.body as UserBody).approverTitle).toBe('FINANCE_HEAD');
    const me = await api(app, staff24).get(`/users/${staff24.userId}`).expect(200);
    expect((me.body as UserBody).approverTitle).toBe('FINANCE_HEAD');
    const cleared = await setTitle(admin, staff24.userId, null).expect(200);
    expect((cleared.body as UserBody).approverTitle).toBeNull();
  });

  it('lets a Super Admin create a user with a title', async () => {
    const created = await createParentStaff('newops@24buy7.test', { approverTitle: 'OPERATIONS_HEAD' });
    expect(created.approverTitle).toBe('OPERATIONS_HEAD');
  });

  it('rejects an invalid title', async () => {
    await setTitle(admin, staff24.userId, 'CEO').expect(400);
  });

  it('refuses everyone who is not a Super Admin', async () => {
    await setTitle(managerG, staffG.userId, 'OPERATIONS_HEAD').expect(403);
    await setTitle(director, staff24.userId, 'OPERATIONS_HEAD').expect(403);
    await setTitle(ops, staff24.userId, 'OPERATIONS_HEAD').expect(403);
    await setTitle(staff24, staff24.userId, 'OPERATIONS_HEAD').expect(403);
    await api(app, managerG)
      .post('/users', {
        email: 'x@grabbit.test',
        password: 'TestPassw0rd!',
        fullName: 'Xavier',
        role: 'STAFF',
        approverTitle: 'FINANCE_HEAD',
      })
      .expect(403);
  });

  it('refuses a title for a client-organization user, a refiller or the Director', async () => {
    await setTitle(admin, staffG.userId, 'OPERATIONS_HEAD').expect(403);
    await setTitle(admin, refiller.userId, 'OPERATIONS_HEAD').expect(403);
    await setTitle(admin, director.userId, 'OPERATIONS_HEAD').expect(403);
    await api(app, admin)
      .post('/users', {
        email: 'ref2@24buy7.test',
        password: 'TestPassw0rd!',
        fullName: 'Refiller Two',
        role: 'REFILLER',
        organizationId: parentOrgId,
        approverTitle: 'FINANCE_HEAD',
      })
      .expect(403);
    for (const s of [staffG, refiller, director]) {
      const body = (await api(app, admin).get(`/users/${s.userId}`).expect(200)).body as UserBody;
      expect(body.approverTitle).toBeNull();
    }
  });

  it('refuses a role change to REFILLER while a title is set, and allows it when the title is cleared too', async () => {
    const person = await createParentStaff('moving@24buy7.test', { approverTitle: 'FINANCE_HEAD' });
    await api(app, admin).patch(`/users/${person.id}`, { role: 'REFILLER' }).expect(400);
    await api(app, admin).patch(`/users/${person.id}`, { role: 'REFILLER', approverTitle: 'FINANCE_HEAD' }).expect(403);
    const moved = await api(app, admin).patch(`/users/${person.id}`, { role: 'REFILLER', approverTitle: null }).expect(200);
    expect(moved.body).toMatchObject({ role: 'REFILLER', approverTitle: null });
  });

  it('lists the titled users and the Director, without inactive users', async () => {
    const list = await approverList(staff24);
    const byEmailName = Object.fromEntries(list.map((a) => [a.fullName, a.approverTitle]));
    expect(byEmailName['Omkar Ops']).toBe('OPERATIONS_HEAD');
    expect(byEmailName['Farah Finance']).toBe('FINANCE_HEAD');
    expect(byEmailName['Dev Director']).toBe('DIRECTOR');
    expect(list.some((a) => a.id === refiller.userId || a.id === staff24.userId)).toBe(false);

    const temp = await createParentStaff('temp-approver@24buy7.test', { approverTitle: 'OPERATIONS_HEAD' });
    expect((await approverList(admin)).some((a) => a.id === temp.id)).toBe(true);
    await api(app, admin).patch(`/users/${temp.id}`, { isActive: false }).expect(200);
    expect((await approverList(admin)).some((a) => a.id === temp.id)).toBe(false);
  });

  it('refuses the approver list to client-organization users and refillers', async () => {
    await api(app, staffG).get('/approvers').expect(403);
    await api(app, managerG).get('/approvers').expect(403);
    await api(app, refiller).get('/approvers').expect(403);
    await api(app, { ...staffG, token: 'bad' }).get('/approvers').expect(401);
  });
});
