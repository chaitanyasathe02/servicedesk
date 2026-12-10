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
      relations: { organization: true },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return user;
  }
}
