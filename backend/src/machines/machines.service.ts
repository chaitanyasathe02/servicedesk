import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Paginated, pageOffset } from '../common/pagination';
import { isMaster, resolveListOrganization } from '../common/scope';
import { User } from '../users/user.entity';
import { UserRole } from '../users/user-role';
import {
  DASHBOARD_DATA_PROVIDER,
  DashboardDataProvider,
  MachineInfo,
  OrderInfo,
} from './dashboard-data-provider';
import { ListMachinesQueryDto } from './list-machines-query.dto';

@Injectable()
export class MachinesService {
  constructor(
    @Inject(DASHBOARD_DATA_PROVIDER) private readonly provider: DashboardDataProvider,
  ) {}

  async listVisible(actor: User, query: ListMachinesQueryDto): Promise<Paginated<MachineInfo>> {
    const organizationId = resolveListOrganization(actor, query.organizationId);
    const machineCodes =
      actor.role === UserRole.REFILLER ? await this.provider.listMachineCodesForRefiller(actor.id) : undefined;
    const { items, total } = await this.provider.listMachines({
      organizationId,
      machineCodes,
      offset: pageOffset(query),
      limit: query.pageSize,
    });
    return { items, total, page: query.page, pageSize: query.pageSize };
  }
  // Returns the machine only if the actor may see it; otherwise 404 so existence is not revealed.
  async getVisible(actor: User, code: string): Promise<MachineInfo> {
    const machine = await this.provider.getMachineByCode(code);
    if (!machine || !(await this.canSee(actor, machine))) {
      throw new NotFoundException('Machine not found');
    }
    return machine;
  }

  async listOrders(actor: User, code: string): Promise<OrderInfo[]> {
    await this.getVisible(actor, code);
    return this.provider.listOrdersForMachine(code);
  }

  private async canSee(actor: User, machine: MachineInfo): Promise<boolean> {
    if (isMaster(actor)) {
      return true;
    }
    if (machine.organizationId !== actor.organizationId) {
      return false;
    }
    if (actor.role === UserRole.REFILLER) {
      const codes = await this.provider.listMachineCodesForRefiller(actor.id);
      return codes.includes(machine.machineCode);
    }
    return true;
  }
}

