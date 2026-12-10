import { INestApplication } from '@nestjs/common';
import { api, createTestApp, login, Session, TEST_PASSWORD } from './helpers';

interface OrgBody {
  id: string;
  name: string;
  isParent: boolean;
}
interface OrgItem extends OrgBody {
  mainAdmin: { email: string; role: string } | null;
  admins: Array<{ email: string; role: string }>;
}
interface UserBody {
  id: string;
  email: string;
  role: string;
  organization: { id: string };
}
interface MachineBody {
  machineCode: string;
  organizationId: string;
}
interface AssignmentBody {
  machineCode: string;
  organizationId: string;
  refillerId: string;
  endedAt: string | null;
}
interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

describe('Scope and permissions', () => {
  let app: INestApplication;
  let admin: Session;
  let director: Session;
  let staff24: Session;
  let managerG: Session;
  let staffG: Session;
  let ravi: Session;
  let ravi1: Session;
  let parentOrg: OrgBody;
  let grabbitOrg: OrgBody;
  let users24: UserBody[];

  const newUser = (suffix: string, role: string, organizationId?: string) => ({
    email: `New.${suffix}@Example.com`,
    password: TEST_PASSWORD,
    fullName: `New ${suffix}`,
    role,
    ...(organizationId ? { organizationId } : {}),
  });

  const page = async <T>(session: Session, path: string): Promise<Page<T>> =>
    (await api(app, session).get(path).expect(200)).body as Page<T>;

  beforeAll(async () => {
    app = await createTestApp();
    admin = await login(app, 'admin@24buy7.test');
    director = await login(app, 'director@24buy7.test');
    staff24 = await login(app, 'staff@24buy7.test');
    managerG = await login(app, 'manager@grabbit.test');
    staffG = await login(app, 'staff@grabbit.test');
    ravi = await login(app, 'ravi.refiller@example.com');
    ravi1 = await login(app, 'ravi.refiller+1@example.com');
    const orgs = await page<OrgBody>(admin, '/organizations?pageSize=100');
    parentOrg = orgs.items.find((o) => o.isParent) as OrgBody;
    grabbitOrg = orgs.items.find((o) => o.name === 'Grabbit Demo') as OrgBody;
    users24 = (await page<UserBody>(admin, `/users?organizationId=${parentOrg.id}`)).items;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('organizations', () => {
    it('master sees all, others only their own', async () => {
      expect((await page<OrgBody>(admin, '/organizations')).total).toBe(14);
      expect((await page<OrgBody>(director, '/organizations')).total).toBe(14);
      const own = await page<OrgBody>(managerG, '/organizations');
      expect(own.total).toBe(1);
      expect(own.items[0].id).toBe(grabbitOrg.id);
    });

    it('master search is case-insensitive and treats wildcards literally', async () => {
      const found = await page<OrgBody>(admin, '/organizations?search=grab');
      expect(found.items.map((o) => o.name)).toEqual(['Grabbit Demo']);
      expect((await page<OrgBody>(admin, '/organizations?search=%25')).total).toBe(0);
      expect((await page<OrgBody>(admin, '/organizations?search=_')).total).toBe(0);
    });

    it('lists the parent first, then by name, with pagination', async () => {
      const first = await page<OrgBody>(admin, '/organizations?pageSize=2');
      expect(first.items).toHaveLength(2);
      expect(first.total).toBe(14);
      expect(first.items[0].isParent).toBe(true);
      const second = await page<OrgBody>(admin, '/organizations?pageSize=2&page=2');
      expect(second.items).toHaveLength(2);
      expect(second.page).toBe(2);
      const firstIds = first.items.map((o) => o.id);
      expect(second.items.some((o) => firstIds.includes(o.id))).toBe(false);
    });

    it('returns mainAdmin and admins (ADMIN first, then MANAGER)', async () => {
      const all = await page<OrgItem>(admin, '/organizations?pageSize=100');
      const byName = (name: string) => all.items.find((o) => o.name === name) as OrgItem;
      const snackbay = byName('Snackbay');
      expect(snackbay.admins.map((a) => a.email)).toEqual(['admin@snackbay.test', 'manager@snackbay.test']);
      expect(snackbay.mainAdmin?.email).toBe('admin@snackbay.test');
      expect(byName('Thane Treats').admins.map((a) => a.role)).toEqual(['ADMIN']);
      expect(byName('CoolCart').mainAdmin).toBeNull();
      expect(byName('CoolCart').admins).toEqual([]);
      expect(byName('Grabbit Demo').mainAdmin?.email).toBe('manager@grabbit.test');
      expect(byName('24buy7').mainAdmin?.email).toBe('admin@24buy7.test');
      expect(JSON.stringify(all)).not.toMatch(/passwordHash/);
    });

    it('GET /organizations/:id works in scope and is 404 outside it', async () => {
      const own = (await api(app, managerG).get(`/organizations/${grabbitOrg.id}`).expect(200)).body as OrgItem;
      expect(own.mainAdmin?.email).toBe('manager@grabbit.test');
      await api(app, managerG).get(`/organizations/${parentOrg.id}`).expect(404);
      await api(app, admin).get(`/organizations/${grabbitOrg.id}`).expect(200);
      await api(app, admin).get('/organizations/not-a-uuid').expect(400);
    });

    it('only the master admin can create organizations, never a parent', async () => {
      await api(app, managerG).post('/organizations', { name: 'X' }).expect(403);
      await api(app, director).post('/organizations', { name: 'X' }).expect(403);
      const res = await api(app, admin).post('/organizations', { name: 'Third Co', isParent: true });
      expect(res.status).toBe(400); // isParent is not an accepted field
      const ok = await api(app, admin).post('/organizations', { name: 'Third Co' }).expect(201);
      expect(ok.body.isParent).toBe(false);
    });
  });

  describe('list organization selection and pagination', () => {
    it('master must send organizationId (400) on users, machines and assignments', async () => {
      for (const path of ['/users', '/machines', '/assignments']) {
        for (const session of [admin, director]) {
          const res = await api(app, session).get(path).expect(400);
          expect(res.body.message).toBe('organizationId is required');
        }
      }
    });

    it('master with the Grabbit id gets only Grabbit rows', async () => {
      const id = grabbitOrg.id;
      const users = await page<UserBody>(admin, `/users?organizationId=${id}`);
      expect(users.items.length).toBeGreaterThan(0);
      expect(users.items.every((u) => u.organization.id === id)).toBe(true);
      const machines = await page<MachineBody>(director, `/machines?organizationId=${id}`);
      expect(machines.items.map((m) => m.machineCode)).toEqual(['40001', '40002']);
      expect(machines.total).toBe(2);
      const assignments = await page<AssignmentBody>(
        admin,
        `/assignments?organizationId=${id}&includeEnded=true`,
      );
      expect(assignments.items.length).toBeGreaterThan(0);
      expect(assignments.items.every((a) => a.organizationId === id)).toBe(true);
    });

    it('non-master with another organization id gets 403 on every list', async () => {
      for (const path of ['/users', '/machines', '/assignments']) {
        await api(app, managerG).get(`${path}?organizationId=${parentOrg.id}`).expect(403);
        await api(app, staffG).get(`${path}?organizationId=${parentOrg.id}`).expect(403);
        await api(app, ravi1).get(`${path}?organizationId=${parentOrg.id}`).expect(403);
      }
    });

    it('non-master may send their own organization id', async () => {
      await api(app, managerG).get(`/users?organizationId=${grabbitOrg.id}`).expect(200);
    });

    it('paginates users with pageSize and total', async () => {
      const first = await page<UserBody>(admin, `/users?organizationId=${parentOrg.id}&pageSize=2`);
      expect(first.items).toHaveLength(2);
      expect(first.total).toBe(users24.length);
      expect(first.total).toBeGreaterThan(2);
      expect(first.page).toBe(1);
      expect(first.pageSize).toBe(2);
      const second = await page<UserBody>(admin, `/users?organizationId=${parentOrg.id}&pageSize=2&page=2`);
      expect(second.items.length).toBeGreaterThan(0);
      const firstIds = first.items.map((u) => u.id);
      expect(second.items.some((u) => firstIds.includes(u.id))).toBe(false);
    });

    it('paginates machines and assignments', async () => {
      const machines = await page<MachineBody>(admin, `/machines?organizationId=${parentOrg.id}&pageSize=2`);
      expect(machines.items.map((m) => m.machineCode)).toEqual(['30089', '30090']);
      expect(machines.total).toBe(3);
      const machines2 = await page<MachineBody>(admin, `/machines?organizationId=${parentOrg.id}&pageSize=2&page=2`);
      expect(machines2.items.map((m) => m.machineCode)).toEqual(['30091']);
      const assignments = await page<AssignmentBody>(
        admin,
        `/assignments?organizationId=${parentOrg.id}&includeEnded=true&pageSize=2`,
      );
      expect(assignments.items).toHaveLength(2);
      expect(assignments.total).toBe(3);
    });

    it('rejects bad pagination values with 400', async () => {
      await api(app, managerG).get('/users?pageSize=101').expect(400);
      await api(app, managerG).get('/users?pageSize=0').expect(400);
      await api(app, managerG).get('/users?page=0').expect(400);
      await api(app, managerG).get('/users?role=KING').expect(400);
    });

    it('filters users by role', async () => {
      const refillers = await page<UserBody>(admin, `/users?organizationId=${parentOrg.id}&role=REFILLER`);
      expect(refillers.items.map((u) => u.email)).toEqual(['ravi.refiller@example.com']);
      expect(refillers.total).toBe(1);
      const grabbitRefillers = await page<UserBody>(managerG, '/users?role=REFILLER');
      expect(grabbitRefillers.items.every((u) => u.role === 'REFILLER')).toBe(true);
      expect(grabbitRefillers.items.map((u) => u.email)).toEqual(['ravi.refiller+1@example.com']);
    });
  });

  describe('cross-organization access fails', () => {
    it('Grabbit manager cannot list 24buy7 users (403)', async () => {
      await api(app, managerG).get(`/users?organizationId=${parentOrg.id}`).expect(403);
    });

    it('Grabbit manager cannot fetch a 24buy7 user by id (404)', async () => {
      await api(app, managerG).get(`/users/${users24[0].id}`).expect(404);
    });

    it('Grabbit manager cannot create a user in 24buy7 (403)', async () => {
      await api(app, managerG).post('/users', newUser('x1', 'STAFF', parentOrg.id)).expect(403);
    });

    it('Grabbit manager cannot see a 24buy7 machine (404)', async () => {
      await api(app, managerG).get('/machines/30089').expect(404);
      await api(app, managerG).get('/machines/30089/orders').expect(404);
    });

    it('Grabbit manager cannot assign a Grabbit refiller to a 24buy7 machine', async () => {
      const res = await api(app, managerG).post('/assignments', { refillerId: ravi1.userId, machineCode: '30089' });
      expect([403, 404]).toContain(res.status);
    });

    it('24buy7 refiller cannot be assigned to a Grabbit machine, even by the master admin', async () => {
      const res = await api(app, admin).post('/assignments', { refillerId: ravi.userId, machineCode: '40001' });
      expect([403, 404]).toContain(res.status);
    });

    it('Grabbit manager cannot assign the 24buy7 refiller (404)', async () => {
      await api(app, managerG).post('/assignments', { refillerId: ravi.userId, machineCode: '40002' }).expect(404);
    });

    it('Grabbit manager cannot PATCH a 24buy7 user', async () => {
      const staff = users24.find((u) => u.email === 'staff@24buy7.test') as UserBody;
      await api(app, managerG).patch(`/users/${staff.id}`, { fullName: 'Hacked' }).expect(404);
      await api(app, managerG).patch(`/users/${staff.id}`, { role: 'ADMIN' }).expect(404);
    });

    it('Grabbit manager sees only Grabbit users and assignments', async () => {
      const list = (await page<UserBody>(managerG, '/users')).items;
      expect(list.map((u) => u.email).sort()).toEqual(
        ['manager@grabbit.test', 'ravi.refiller+1@example.com', 'staff@grabbit.test'].sort(),
      );
      const assignments = (await page<AssignmentBody>(managerG, '/assignments?includeEnded=true')).items;
      expect(assignments.map((a) => a.machineCode)).toEqual(['40001']);
    });
  });

  describe('guardrails', () => {
    it('Grabbit manager cannot create ADMIN or DIRECTOR in 24buy7', async () => {
      await api(app, managerG).post('/users', newUser('a', 'ADMIN', parentOrg.id)).expect(403);
      await api(app, managerG).post('/users', newUser('d', 'DIRECTOR', parentOrg.id)).expect(403);
    });

    it('Grabbit manager can create MANAGER, STAFF and REFILLER in Grabbit', async () => {
      for (const role of ['MANAGER', 'STAFF', 'REFILLER']) {
        const res = await api(app, managerG).post('/users', newUser(`g-${role}`, role)).expect(201);
        expect(res.body.email).toBe(`new.g-${role}@example.com`.toLowerCase());
        expect(res.body.organization.id).toBe(grabbitOrg.id);
        expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
      }
    });

    it('Grabbit manager can create an ADMIN inside Grabbit (not master scope)', async () => {
      await api(app, managerG).post('/users', newUser('g-admin', 'ADMIN', grabbitOrg.id)).expect(201);
    });

    it('returns 409 for a duplicate email', async () => {
      const res = await api(app, managerG).post('/users', newUser('g-STAFF', 'STAFF')).expect(409);
      expect(res.body.message).toBe('Email already in use');
    });

    it('staff and director cannot create users', async () => {
      await api(app, staff24).post('/users', newUser('s', 'STAFF')).expect(403);
      await api(app, director).post('/users', newUser('dir', 'STAFF')).expect(403);
      await api(app, staffG).post('/users', newUser('sg', 'STAFF')).expect(403);
      await api(app, ravi).post('/users', newUser('rv', 'STAFF')).expect(403);
    });

    it('master admin can create in Grabbit and in 24buy7', async () => {
      await api(app, admin).post('/users', newUser('m-g', 'STAFF', grabbitOrg.id)).expect(201);
      await api(app, admin).post('/users', newUser('m-p', 'STAFF', parentOrg.id)).expect(201);
    });

    it('rejects a bad body with 400 (invalid role, short password, bad uuid)', async () => {
      await api(app, admin).post('/users', { ...newUser('bad', 'KING') }).expect(400);
      await api(app, admin).post('/users', { ...newUser('bad2', 'STAFF'), password: 'short' }).expect(400);
      await api(app, admin).post('/users', { ...newUser('bad3', 'STAFF'), organizationId: 'nope' }).expect(400);
    });

    it('a same-org manager cannot promote a user to master scope or edit a master user', async () => {
      const parentStaffManager = (
        await api(app, admin).post('/users', newUser('p-mgr', 'MANAGER', parentOrg.id)).expect(201)
      ).body as UserBody;
      const mgrSession = await login(app, parentStaffManager.email);
      const staff = users24.find((u) => u.email === 'staff@24buy7.test') as UserBody;
      await api(app, mgrSession).patch(`/users/${staff.id}`, { role: 'ADMIN' }).expect(403);
      const adminUser = users24.find((u) => u.email === 'admin@24buy7.test') as UserBody;
      await api(app, mgrSession).patch(`/users/${adminUser.id}`, { fullName: 'Nope' }).expect(403);
      await api(app, mgrSession).post('/users', newUser('p-adm', 'ADMIN')).expect(403);
    });

    it('PATCH: manager can edit own-org users, cannot deactivate self', async () => {
      const gita = (await page<UserBody>(managerG, '/users')).items.find(
        (u) => u.email === 'staff@grabbit.test',
      ) as UserBody;
      const res = await api(app, managerG).patch(`/users/${gita.id}`, { fullName: 'Gita Renamed' }).expect(200);
      expect(res.body.fullName).toBe('Gita Renamed');
      await api(app, managerG).patch(`/users/${managerG.userId}`, { isActive: false }).expect(400);
    });
  });

  describe('machines and refillers', () => {
    it('master sees the chosen organization; staff see their own organization', async () => {
      const own = await page<MachineBody>(admin, `/machines?organizationId=${parentOrg.id}`);
      expect(own.items.map((m) => m.machineCode)).toEqual(['30089', '30090', '30091']);
      expect(own.total).toBe(3);
      const dir = await page<MachineBody>(director, `/machines?organizationId=${grabbitOrg.id}`);
      expect(dir.items).toHaveLength(2);
      expect((await page<MachineBody>(staff24, '/machines')).items.map((m) => m.machineCode)).toEqual([
        '30089',
        '30090',
        '30091',
      ]);
      expect((await page<MachineBody>(staffG, '/machines')).items.map((m) => m.machineCode)).toEqual([
        '40001',
        '40002',
      ]);
    });

    it('refiller sees only machines with an active assignment', async () => {
      const list = await page<MachineBody>(ravi, '/machines');
      expect(list.items.map((m) => m.machineCode)).toEqual(['30089', '30090']);
      expect(list.total).toBe(2);
      const list1 = await page<MachineBody>(ravi1, '/machines');
      expect(list1.items.map((m) => m.machineCode)).toEqual(['40001']);
    });

    it('refiller gets 404 for ended, unassigned and other-org machines', async () => {
      await api(app, ravi).get('/machines/30091').expect(404);
      await api(app, ravi).get('/machines/40001').expect(404);
      await api(app, ravi).get('/machines/30091/orders').expect(404);
      await api(app, ravi).get('/machines/30089').expect(200);
      const orders = await api(app, ravi).get('/machines/30089/orders').expect(200);
      expect(orders.body).toHaveLength(5);
      expect(orders.body[0]).toEqual(
        expect.objectContaining({ orderId: expect.any(String), machineCode: '30089', amount: expect.any(Number) }),
      );
    });

    it('refiller GET /users returns only self and cannot read others', async () => {
      const list = (await page<UserBody>(ravi, '/users')).items;
      expect(list.map((u) => u.email)).toEqual(['ravi.refiller@example.com']);
      await api(app, ravi).get(`/users/${staff24.userId}`).expect(404);
      await api(app, ravi).get(`/users?organizationId=${grabbitOrg.id}`).expect(403);
    });

    it('staff sees own-org users read-only', async () => {
      const list = (await page<UserBody>(staff24, '/users')).items;
      expect(list.length).toBeGreaterThanOrEqual(5);
      const other = list.find((u) => u.id !== staff24.userId)!;
      await api(app, staff24).patch(`/users/${other.id}`, { fullName: 'X' }).expect(403);
    });

    it('assignments: end keeps history, then ended machine disappears for the refiller', async () => {
      const mgr = await api(app, managerG).post('/assignments', { refillerId: ravi1.userId, machineCode: '40002' }).expect(201);
      await api(app, managerG).post('/assignments', { refillerId: ravi1.userId, machineCode: '40002' }).expect(409);
      expect((await page<MachineBody>(ravi1, '/machines')).items.map((m) => m.machineCode)).toEqual([
        '40001',
        '40002',
      ]);

      await api(app, managerG).post(`/assignments/${mgr.body.id}/end`).expect(200);
      await api(app, managerG).post(`/assignments/${mgr.body.id}/end`).expect(409);
      expect((await page<MachineBody>(ravi1, '/machines')).items.map((m) => m.machineCode)).toEqual(['40001']);
      const history = (await page<AssignmentBody>(managerG, '/assignments?includeEnded=true&machineCode=40002')).items;
      expect(history).toHaveLength(1);
      expect(history[0].endedAt).not.toBeNull();
    });

    it('assignments: parallel duplicate requests create only one active assignment', async () => {
      // 40002 was assigned and then ended above, so re-assigning must be allowed exactly once.
      const body = { refillerId: ravi1.userId, machineCode: '40002' };
      const results = await Promise.all([
        api(app, managerG).post('/assignments', body),
        api(app, managerG).post('/assignments', body),
        api(app, managerG).post('/assignments', body),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
      const active = await page<AssignmentBody>(managerG, '/assignments?machineCode=40002');
      expect(active.items).toHaveLength(1);
    });

    it('assignment rules: staff and refillers cannot assign; target must be an active refiller', async () => {
      await api(app, staff24).post('/assignments', { refillerId: ravi.userId, machineCode: '30091' }).expect(403);
      await api(app, ravi).post('/assignments', { refillerId: ravi.userId, machineCode: '30091' }).expect(403);
      await api(app, director).post('/assignments', { refillerId: ravi.userId, machineCode: '30091' }).expect(403);
      await api(app, admin).post('/assignments', { refillerId: staff24.userId, machineCode: '30091' }).expect(400);
      await api(app, admin).post('/assignments', { refillerId: ravi.userId, machineCode: '30091' }).expect(201);
    });

    it('assignment list: director can view an organization, refiller sees only own', async () => {
      const all = await page<AssignmentBody>(
        director,
        `/assignments?organizationId=${parentOrg.id}&includeEnded=true`,
      );
      expect(all.items.length).toBeGreaterThanOrEqual(3);
      const mine = await page<AssignmentBody>(ravi, '/assignments');
      expect(mine.items.length).toBeGreaterThan(0);
      expect(mine.items.every((a) => a.refillerId === ravi.userId)).toBe(true);
    });
  });
});
