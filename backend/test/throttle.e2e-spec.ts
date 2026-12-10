import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './helpers';

describe('Login throttling', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.THROTTLE_LIMIT = '3';
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 429 in the standard error shape after THROTTLE_LIMIT attempts', async () => {
    const attempt = () =>
      request(app.getHttpServer()).post('/api/auth/login').send({ email: 'admin@24buy7.test', password: 'wrong' });
    for (let i = 0; i < 3; i += 1) {
      await attempt().expect(401);
    }
    const res = await attempt().expect(429);
    expect(res.body).toEqual(
      expect.objectContaining({ statusCode: 429, message: expect.any(String), error: expect.any(String) }),
    );
  });
});
