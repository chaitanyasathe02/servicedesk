import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AppEnv } from '../config/env.validation';
import { CurrentUser } from '../common/current-user.decorator';
import { readCookie } from '../common/cookies';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { PublicUser, toPublicUser } from '../common/public-user';
import { User } from '../users/user.entity';
import { AuthResult, AuthService, REFRESH_TOKEN_TTL_MS } from './auth.service';
import { LoginDto } from './dto/login.dto';

const REFRESH_COOKIE = 'sd_refresh';
const REFRESH_COOKIE_PATH = '/api/auth';

interface SessionResponse {
  accessToken: string;
  user: PublicUser;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<SessionResponse> {
    return this.respondWithSession(res, await this.auth.login(dto.email, dto.password));
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<SessionResponse> {
    return this.respondWithSession(res, await this.auth.refresh(readCookie(req, REFRESH_COOKIE)));
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readCookie(req, REFRESH_COOKIE));
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: User): PublicUser {
    return toPublicUser(user);
  }

  private respondWithSession(res: Response, result: AuthResult): SessionResponse {
    res.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...this.cookieOptions(),
      maxAge: REFRESH_TOKEN_TTL_MS,
    });
    return { accessToken: result.accessToken, user: result.user };
  }

  private cookieOptions(): { httpOnly: true; sameSite: 'lax'; path: string; secure: boolean } {
    return {
      httpOnly: true,
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      secure: this.config.get('NODE_ENV', { infer: true }) === 'production',
    };
  }
}
