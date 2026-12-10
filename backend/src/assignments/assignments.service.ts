import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, QueryFailedError, Repository } from 'typeorm';
import { Paginated, pageOffset } from '../common/pagination';
import { assertCanManageAssignments, isMaster, resolveListOrganization } from '../common/scope';
import { MachinesService } from '../machines/machines.service';
import { RefillerMachineAssignment } from '../machines/refiller-machine-assignment.entity';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import { ListAssignmentsQueryDto } from './dto/assignments.dto';

const ALREADY_ASSIGNED = 'This refiller is already assigned to this machine';

export interface PublicAssignment {
  id: string;
  refillerId: string;
  refillerName: string;
  refillerEmail: string;
  organizationId: string;
  machineCode: string;
  assignedAt: Date;
  endedAt: Date | null;
  assignedBy: string;
}

function toPublicAssignment(row: RefillerMachineAssignment): PublicAssignment {
  return {
    id: row.id,
    refillerId: row.userId,
    refillerName: row.user.fullName,
    refillerEmail: row.user.email,
    organizationId: row.organizationId,
    machineCode: row.machineCode,
    assignedAt: row.assignedAt,
    endedAt: row.endedAt,
    assignedBy: row.assignedBy,
  };
}

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly machines: MachinesService,
    @InjectRepository(RefillerMachineAssignment)
    private readonly assignments: Repository<RefillerMachineAssignment>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async list(actor: User, query: ListAssignmentsQueryDto): Promise<Paginated<PublicAssignment>> {
    const organizationId = resolveListOrganization(actor, query.organizationId);
    const qb = this.assignments
      .createQueryBuilder('assignment')
      .innerJoinAndSelect('assignment.user', 'user')
      .where('assignment.organizationId = :organizationId', { organizationId })
      .orderBy('assignment.assignedAt', 'DESC')
      .addOrderBy('assignment.id', 'ASC')
      .skip(pageOffset(query))
      .take(query.pageSize);

    if (actor.role === UserRole.REFILLER) {
      qb.andWhere('assignment.userId = :self', { self: actor.id });
    }
    if (query.refillerId) {
      qb.andWhere('assignment.userId = :refillerId', { refillerId: query.refillerId });
    }
    if (query.machineCode) {
      qb.andWhere('assignment.machineCode = :machineCode', { machineCode: query.machineCode });
    }
    if (!query.includeEnded) {
      qb.andWhere('assignment.endedAt IS NULL');
    }
    const [rows, total] = await qb.getManyAndCount();
    return { items: rows.map(toPublicAssignment), total, page: query.page, pageSize: query.pageSize };
  }
  async create(actor: User, refillerId: string, machineCode: string): Promise<PublicAssignment> {
    const refiller = await this.users.findOne({ where: { id: refillerId } });
    if (!refiller || !(isMaster(actor) || refiller.organizationId === actor.organizationId)) {
      throw new NotFoundException('Refiller not found');
    }
    const machine = await this.machines.getVisible(actor, machineCode);
    assertCanManageAssignments(actor, refiller.organizationId, machine.organizationId);

    if (refiller.role !== UserRole.REFILLER || !refiller.isActive) {
      throw new BadRequestException('The user must be an active refiller');
    }
    const active = await this.assignments.exists({
      where: { userId: refiller.id, machineCode: machine.machineCode, endedAt: IsNull() },
    });
    if (active) {
      throw new ConflictException(ALREADY_ASSIGNED);
    }

    const row = this.assignments.create({
      id: randomUUID(),
      userId: refiller.id,
      organizationId: machine.organizationId,
      machineCode: machine.machineCode,
      assignedAt: new Date(),
      endedAt: null,
      assignedBy: actor.id,
    });
    try {
      // insert, not save: save() would re-read the row and this is a write-only path.
      await this.assignments.insert(row);
    } catch (error) {
      // The unique active_key index catches a parallel request that passed the check above.
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY') {
        throw new ConflictException(ALREADY_ASSIGNED);
      }
      throw error;
    }
    row.user = refiller;
    return toPublicAssignment(row);
  }

  async end(actor: User, id: string): Promise<PublicAssignment> {
    const assignment = await this.assignments.findOne({ where: { id }, relations: { user: true } });
    if (!assignment || !(isMaster(actor) || assignment.organizationId === actor.organizationId)) {
      throw new NotFoundException('Assignment not found');
    }
    assertCanManageAssignments(actor, assignment.organizationId, assignment.organizationId);

    const endedAt = new Date();
    const result = await this.assignments.update({ id: assignment.id, endedAt: IsNull() }, { endedAt });
    if (result.affected !== 1) {
      throw new ConflictException('Assignment is already ended');
    }
    assignment.endedAt = endedAt;
    return toPublicAssignment(assignment);
  }
}

