import { createHmac, randomBytes, randomUUID } from 'crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { AppEnv } from '../config/env.validation';
import { PublicUser, toPublicUser } from '../common/public-user';
import { User } from '../users/user.entity';
import { RefreshToken } from './refresh-token.entity';

export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const INVALID_LOGIN = 'Invalid email or password';

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  private readonly dummyHash: string;
  private readonly refreshSecret: string;

  constructor(
    config: ConfigService<AppEnv, true>,
    private readonly jwt: JwtService,
    private readonly dataSource: DataSource,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    this.refreshSecret = config.get('JWT_REFRESH_SECRET', { infer: true });
    // Compared against when the email is unknown, so timing does not reveal which emails exist.
    this.dummyHash = bcrypt.hashSync(randomUUID(), config.get('BCRYPT_ROUNDS', { infer: true }));
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.organization', 'organization')
      .where('user.email = :email', { email })
      .getOne();

    const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : this.dummyHash);
    if (!user || !passwordOk || !user.isActive) {
      throw new UnauthorizedException(INVALID_LOGIN);
    }
    return this.dataSource.transaction((manager) => this.issueTokens(manager, user));
  }

  async refresh(rawToken: string | undefined): Promise<AuthResult> {
    if (!rawToken) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    const tokenHash = this.hashToken(rawToken);
    return this.dataSource.transaction(async (manager) => {
      const stored = await manager.getRepository(RefreshToken).findOne({ where: { tokenHash } });
      if (!stored || stored.revokedAt !== null || stored.expiresAt.getTime() <= Date.now()) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }
      // Conditional update so two parallel refreshes cannot both rotate the same token.
      const revoked = await manager
        .getRepository(RefreshToken)
        .update({ id: stored.id, revokedAt: IsNull() }, { revokedAt: new Date() });
      if (revoked.affected !== 1) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }
      const user = await manager.getRepository(User).findOne({
        where: { id: stored.userId },
        relations: { organization: true, reportingPersons: true },
      });
      if (!user || !user.isActive) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }
      return this.issueTokens(manager, user);
    });
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) {
      return;
    }
    await this.dataSource
      .getRepository(RefreshToken)
      .update({ tokenHash: this.hashToken(rawToken), revokedAt: IsNull() }, { revokedAt: new Date() });
  }

  private async issueTokens(manager: EntityManager, user: User): Promise<AuthResult> {
    const rawToken = randomBytes(32).toString('base64url');
    await manager.getRepository(RefreshToken).insert({
      id: randomUUID(),
      userId: user.id,
      tokenHash: this.hashToken(rawToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      revokedAt: null,
    });
    // issuedAtMs lets JwtStrategy compare with credentials_changed_at to the millisecond.
    const accessToken = await this.jwt.signAsync({ sub: user.id, issuedAtMs: Date.now() });
    return { accessToken, refreshToken: rawToken, user: toPublicUser(user) };
  }

  private hashToken(rawToken: string): string {
    return createHmac('sha256', this.refreshSecret).update(rawToken).digest('hex');
  }
}
