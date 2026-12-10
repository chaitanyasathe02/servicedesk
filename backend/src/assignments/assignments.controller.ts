import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { Paginated } from '../common/pagination';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { Roles, RolesGuard } from '../common/roles.guard';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import { AssignmentsService, PublicAssignment } from './assignments.service';
import { CreateAssignmentDto, ListAssignmentsQueryDto } from './dto/assignments.dto';

@Controller('assignments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  list(@CurrentUser() actor: User, @Query() query: ListAssignmentsQueryDto): Promise<Paginated<PublicAssignment>> {
    return this.assignments.list(actor, query);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  create(@CurrentUser() actor: User, @Body() dto: CreateAssignmentDto): Promise<PublicAssignment> {
    return this.assignments.create(actor, dto.refillerId, dto.machineCode);
  }

  @Post(':id/end')
  @HttpCode(200)
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  end(@CurrentUser() actor: User, @Param('id', ParseUUIDPipe) id: string): Promise<PublicAssignment> {
    return this.assignments.end(actor, id);
  }
}

