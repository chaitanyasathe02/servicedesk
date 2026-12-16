import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { AppEnv } from '../config/env.validation';
import { User } from '../users/user.entity';

interface AccessTokenPayload {
  sub: string;
  // Issue time in milliseconds, set by AuthService.
  issuedAtMs?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService<AppEnv, true>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_ACCESS_SECRET', { infer: true }),
    });
  }

  // The user is reloaded on every request so deactivation takes effect immediately.
  async validate(payload: AccessTokenPayload): Promise<User> {
    const user = await this.users.findOne({
      where: { id: payload.sub },
      relations: { organization: true, reportingPersons: true },
    });
    if (!user || !user.isActive || this.issuedBeforeCredentialChange(payload, user)) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return user;
  }

  // A token from before an email, organization or password change by someone else no longer works.
  private issuedBeforeCredentialChange(payload: AccessTokenPayload, user: User): boolean {
    if (user.credentialsChangedAt === null) {
      return false;
    }
    // Tokens without issuedAtMs predate this check and are at most 15 minutes old; treat them as old.
    return (payload.issuedAtMs ?? 0) < user.credentialsChangedAt.getTime();
  }
}
