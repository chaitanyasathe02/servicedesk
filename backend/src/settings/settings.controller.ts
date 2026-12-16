import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { User } from '../users/user.entity';
import { UpdateNotPickedUpThresholdDto, UpdateTicketVisibilityDto } from './settings.dto';
import { NotPickedUpThresholdSetting, SettingsService, TicketVisibilitySetting } from './settings.service';

@Controller('settings')
@UseGuards(JwtAuthGuard)
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('ticket-visibility')
  getTicketVisibility(@CurrentUser() actor: User): Promise<TicketVisibilitySetting> {
    return this.settings.getTicketVisibility(actor);
  }

  @Get('ticket-visibility/me')
  getMyTicketVisibility(@CurrentUser() actor: User): Promise<{ canSeeAllTickets: boolean }> {
    return this.settings.getMyTicketVisibility(actor);
  }

  @Put('ticket-visibility')
  setTicketVisibility(
    @CurrentUser() actor: User,
    @Body() dto: UpdateTicketVisibilityDto,
  ): Promise<TicketVisibilitySetting> {
    return this.settings.setTicketVisibility(actor, dto.roles);
  }

  @Get('not-picked-up-threshold')
  getNotPickedUpThreshold(@CurrentUser() actor: User): Promise<NotPickedUpThresholdSetting> {
    return this.settings.getNotPickedUpThreshold(actor);
  }

  @Put('not-picked-up-threshold')
  setNotPickedUpThreshold(
    @CurrentUser() actor: User,
    @Body() dto: UpdateNotPickedUpThresholdDto,
  ): Promise<NotPickedUpThresholdSetting> {
    return this.settings.setNotPickedUpThreshold(actor, dto.hours);
  }
}
