import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { User } from '../users/user.entity';
import { OverviewQueryDto } from './overview.dto';
import { Overview, OverviewService } from './overview.service';

@Controller('overview')
@UseGuards(JwtAuthGuard)
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  get(@CurrentUser() actor: User, @Query() query: OverviewQueryDto): Promise<Overview> {
    return this.overview.get(actor, query.organizationId);
  }
}
