import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { Paginated } from '../common/pagination';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { PublicOrganization } from '../common/public-user';
import { User } from '../users/user.entity';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { ListOrganizationsQueryDto } from './dto/list-organizations-query.dto';
import { OrganizationsService, OrganizationSummary } from './organizations.service';

@Controller('organizations')
@UseGuards(JwtAuthGuard)
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  list(
    @CurrentUser() user: User,
    @Query() query: ListOrganizationsQueryDto,
  ): Promise<Paginated<OrganizationSummary>> {
    return this.organizations.listVisible(user, query);
  }

  @Get(':id')
  get(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationSummary> {
    return this.organizations.getVisible(user, id);
  }

  @Post()
  create(@CurrentUser() user: User, @Body() dto: CreateOrganizationDto): Promise<PublicOrganization> {
    return this.organizations.create(user, dto.name);
  }
}
