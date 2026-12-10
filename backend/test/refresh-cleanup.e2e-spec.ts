import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { RefreshToken } from '../src/auth/refresh-token.entity';
import { RefreshTokenCleanupService } from '../src/auth/refresh-token-cleanup.service';
import { User } from '../src/users/user.entity';
import { createTestApp } from './helpers';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Refresh token cleanup', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('deletes tokens expired or revoked more than 30 days ago and keeps the rest', async () => {
    const dataSource = app.get(DataSource);
    const tokens = dataSource.getRepository(RefreshToken);
    const user = (await dataSource.getRepository(User).findOneOrFail({ where: { email: 'admin@24buy7.test' } }));
    const now = Date.now();
    const make = (label: string, expiresAt: Date, revokedAt: Date | null) =>
      tokens.save(
        tokens.create({ id: randomUUID(), userId: user.id, tokenHash: `cleanup-${label}-${randomUUID()}`.slice(0, 64), expiresAt, revokedAt }),
      );
    const oldExpired = await make('expired', new Date(now - 40 * DAY_MS), null);
    const oldRevoked = await make('revoked', new Date(now + 5 * DAY_MS), new Date(now - 31 * DAY_MS));
    const fresh = await make('fresh', new Date(now + 5 * DAY_MS), null);
    const recentlyExpired = await make('recent', new Date(now - 2 * DAY_MS), new Date(now - 1 * DAY_MS));

    const deleted = await app.get(RefreshTokenCleanupService).purgeOld();

    expect(deleted).toBe(2);
    const remaining = (await tokens.find()).map((t) => t.id);
    expect(remaining).toContain(fresh.id);
    expect(remaining).toContain(recentlyExpired.id);
    expect(remaining).not.toContain(oldExpired.id);
    expect(remaining).not.toContain(oldRevoked.id);
  });
});
