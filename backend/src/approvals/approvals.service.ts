import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApproverTitle } from '../users/approver-title';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';

export type ApproverKind = ApproverTitle | 'DIRECTOR';

export interface ApproverSummary {
  id: string;
  fullName: string;
  approverTitle: ApproverKind;
}

@Injectable()
export class ApprovalsService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  // Approvals are 24buy7-only for now: only active, non-refiller users of the parent organization may see the list.
  async listApprovers(actor: User): Promise<ApproverSummary[]> {
    if (!actor.organization.isParent || actor.role === UserRole.REFILLER) {
      throw new ForbiddenException('Approvals are available to 24buy7 staff only');
    }
    const rows = await this.users
      .createQueryBuilder('user')
      .innerJoin('user.organization', 'organization')
      .where('organization.isParent = :parent', { parent: true })
      .andWhere('user.isActive = :active', { active: true })
      .andWhere('user.role <> :refiller', { refiller: UserRole.REFILLER })
      .andWhere('(user.role = :director OR user.approverTitle IS NOT NULL)', { director: UserRole.DIRECTOR })
      .orderBy('user.fullName', 'ASC')
      .addOrderBy('user.id', 'ASC')
      .getMany();
    return rows.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      approverTitle: u.role === UserRole.DIRECTOR ? 'DIRECTOR' : (u.approverTitle as ApproverTitle),
    }));
  }
}
