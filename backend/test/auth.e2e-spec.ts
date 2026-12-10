import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, login, TEST_PASSWORD } from './helpers';

describe('Auth', () => {
  let app: INestApplication;
  const post = (path: string) => request(app.getHttpServer()).post(`/api${path}`);

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('logs in, sets the refresh cookie and never returns a password hash', async () => {
    const res = await post('/auth/login').send({ email: 'admin@24buy7.test', password: TEST_PASSWORD }).expect(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toEqual(
      expect.objectContaining({ email: 'admin@24buy7.test', role: 'ADMIN' }),
    );
    expect(res.body.user.organization).toEqual(expect.objectContaining({ name: '24buy7', isParent: true }));
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash/i);
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('sd_refresh='));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\/api\/auth/);
  });

  it('keeps the plus part of the email and normalises case', async () => {
    const res = await post('/auth/login')
      .send({ email: '  Ravi.Refiller+1@Example.com ', password: TEST_PASSWORD })
      .expect(200);
    expect(res.body.user.email).toBe('ravi.refiller+1@example.com');
    expect(res.body.user.organization.name).toBe('Grabbit Demo');
  });

  it('gives the same 401 message for wrong password, unknown email and inactive user', async () => {
    const admin = await login(app, 'admin@24buy7.test');
    const orgs = await request(app.getHttpServer())
      .get('/api/organizations?search=grab')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    const grabbitId = orgs.body.items[0].id as string;
    const users = await request(app.getHttpServer())
      .get('/api/users?organizationId=' + grabbitId)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    const gita = (users.body.items as Array<{ id: string; email: string }>).find((u) => u.email === 'staff@grabbit.test');
    await request(app.getHttpServer())
      .patch(`/api/users/${gita?.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: false })
      .expect(200);

    const bodies = await Promise.all([
      post('/auth/login').send({ email: 'admin@24buy7.test', password: 'wrong-password' }).expect(401),
      post('/auth/login').send({ email: 'nobody@24buy7.test', password: TEST_PASSWORD }).expect(401),
      post('/auth/login').send({ email: 'staff@grabbit.test', password: TEST_PASSWORD }).expect(401),
    ]);
    for (const res of bodies) {
      expect(res.body).toEqual({ statusCode: 401, message: 'Invalid email or password', error: 'Unauthorized' });
    }
  });

  it('rejects an invalid login body with 400', async () => {
    await post('/auth/login').send({ email: 'not-an-email', password: '' }).expect(400);
  });

  it('rotates the refresh token: the old cookie stops working', async () => {
    const session = await login(app, 'director@24buy7.test');
    const refreshed = await post('/auth/refresh').set('Cookie', session.cookie).expect(200);
    expect(refreshed.body.accessToken).toEqual(expect.any(String));
    const newCookie = (refreshed.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith('sd_refresh='),
    ) as string;
    expect(newCookie.split(';')[0]).not.toBe(session.cookie.split(';')[0]);

    await post('/auth/refresh').set('Cookie', session.cookie).expect(401);
    await post('/auth/refresh').set('Cookie', newCookie).expect(200);
  });

  it('refresh without a cookie is 401', async () => {
    await post('/auth/refresh').expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const session = await login(app, 'staff@24buy7.test');
    await post('/auth/logout').set('Cookie', session.cookie).expect(204);
    await post('/auth/refresh').set('Cookie', session.cookie).expect(401);
  });

  it('stores only a hash of the refresh token', async () => {
    const session = await login(app, 'staff@24buy7.test');
    const raw = decodeURIComponent(session.cookie.split(';')[0].split('=')[1]);
    const rows = await app.get(DataSource).query('SELECT token_hash FROM refresh_tokens');
    expect((rows as Array<{ token_hash: string }>).some((r) => r.token_hash === raw)).toBe(false);
  });

  it('GET /auth/me needs a token and returns the current user', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', 'Bearer garbage').expect(401);
    const session = await login(app, 'manager@grabbit.test');
    const res = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${session.token}`)
      .expect(200);
    expect(res.body.email).toBe('manager@grabbit.test');
  });

  it('deactivating a user invalidates an existing access token', async () => {
    const admin = await login(app, 'admin@24buy7.test');
    const target = await login(app, 'staff@24buy7.test');
    await request(app.getHttpServer())
      .patch(`/api/users/${target.userId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: false })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${target.token}`)
      .expect(401);
    await post('/auth/refresh').set('Cookie', target.cookie).expect(401);
  });
});



