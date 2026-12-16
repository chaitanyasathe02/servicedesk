import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { Paginated } from '../common/pagination';
import { PublicUser } from '../common/public-user';
import { Roles, RolesGuard } from '../common/roles.guard';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { HierarchyQueryDto, SetReportingPersonsDto } from './dto/hierarchy.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './user.entity';
import { UserRole } from './user-role';
import { HierarchyUser, UsersService } from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@CurrentUser() actor: User, @Query() query: ListUsersQueryDto): Promise<Paginated<PublicUser>> {
    return this.users.list(actor, query);
  }

  @Get('hierarchy')
  hierarchy(@CurrentUser() actor: User, @Query() query: HierarchyQueryDto): Promise<{ items: HierarchyUser[] }> {
    return this.users.hierarchy(actor, query.organizationId);
  }

  @Get(':id')
  get(@CurrentUser() actor: User, @Param('id', ParseUUIDPipe) id: string): Promise<PublicUser> {
    return this.users.get(actor, id);
  }

  @Get(':id/open-work')
  openWork(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ ownedOpenTickets: number; pendingIncomingTransfers: number }> {
    return this.users.openWork(actor, id);
  }

  // DIRECTOR is allowed through only to grant Super Admin access; scope.ts enforces that.
  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER, UserRole.DIRECTOR)
  create(@CurrentUser() actor: User, @Body() dto: CreateUserDto): Promise<PublicUser> {
    return this.users.create(actor, dto);
  }

  @Put(':id/reporting-persons')
  setReportingPersons(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetReportingPersonsDto,
  ): Promise<PublicUser> {
    return this.users.setReportingPersons(actor, id, dto.reportingPersonIds);
  }

  // Any role may edit its own name and password; everything else is enforced in scope.ts.
  @Patch(':id')
  update(
    @CurrentUser() actor: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<PublicUser> {
    return this.users.update(actor, id, dto);
  }
}


