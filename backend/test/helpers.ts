import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/configure-app';
import { seedDemoData } from '../src/seed/seed-demo-data';
import { seedExtraOrganizations } from '../src/seed/seed-extra-organizations';

export const TEST_PASSWORD = 'TestPassw0rd!';

export interface Session {
  token: string;
  cookie: string;
  userId: string;
}

export async function createTestApp(): Promise<INestApplication> {
  // Imported late so env set by setup-env / the test file is already in place.
  const { AppModule } = await import('../src/app.module');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  const dataSource = app.get(DataSource);
  if (dataSource.options.database !== 'servicedesk_test') {
    throw new Error('Refusing to reset a database that is not servicedesk_test');
  }
  await dataSource.dropDatabase();
  await dataSource.runMigrations();
  await seedDemoData(dataSource, TEST_PASSWORD, 4);
  await seedExtraOrganizations(dataSource, TEST_PASSWORD, 4);
  return app;
}

export async function login(app: INestApplication, email: string, password = TEST_PASSWORD): Promise<Session> {
  const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password }).expect(200);
  const cookies = res.headers['set-cookie'] as unknown as string[];
  return {
    token: res.body.accessToken as string,
    cookie: cookies.find((c) => c.startsWith('sd_refresh=')) as string,
    userId: res.body.user.id as string,
  };
}

export function api(app: INestApplication, session: Session) {
  const server = app.getHttpServer();
  const auth = { Authorization: `Bearer ${session.token}` };
  return {
    get: (path: string) => request(server).get(`/api${path}`).set(auth),
    post: (path: string, body?: object) => request(server).post(`/api${path}`).set(auth).send(body),
    put: (path: string, body?: object) => request(server).put(`/api${path}`).set(auth).send(body),
    delete: (path: string) => request(server).delete(`/api${path}`).set(auth),
    patch: (path: string, body?: object) => request(server).patch(`/api${path}`).set(auth).send(body),
  };
}

