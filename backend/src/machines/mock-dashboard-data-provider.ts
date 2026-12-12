import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  DashboardDataProvider,
  MachineFilter,
  MachineInfo,
  MachinePage,
  OrderInfo,
} from './dashboard-data-provider';
import { MachineReference } from './machine-reference.entity';
import { RefillerMachineAssignment } from './refiller-machine-assignment.entity';

const PRODUCTS: ReadonlyArray<{ name: string; price: number }> = [
  { name: 'Cold Coffee', price: 40 },
  { name: 'Masala Chips', price: 20 },
  { name: 'Mineral Water', price: 15 },
  { name: 'Protein Bar', price: 60 },
  { name: 'Iced Tea', price: 35 },
];
const STATUSES = ['COMPLETED', 'COMPLETED', 'COMPLETED', 'FAILED', 'COMPLETED'];
const BASE_TIME = Date.UTC(2026, 0, 1, 9, 0, 0);
const ORDERS_PER_MACHINE = 5;

@Injectable()
export class MockDashboardDataProvider implements DashboardDataProvider {
  constructor(
    @InjectRepository(MachineReference) private readonly machines: Repository<MachineReference>,
    // Mock sample data only: the real dashboard owns refiller assignments.
    @InjectRepository(RefillerMachineAssignment)
    private readonly assignments: Repository<RefillerMachineAssignment>,
  ) {}

  async listMachineCodesForRefiller(refillerUserId: string): Promise<string[]> {
    const rows = await this.assignments.find({ where: { userId: refillerUserId, endedAt: IsNull() } });
    return rows.map((row) => row.machineCode);
  }

  async getMachineByCode(code: string): Promise<MachineInfo | null> {
    const machine = await this.machines.findOne({ where: { machineCode: code } });
    return machine ? this.toInfo(machine) : null;
  }

  async listMachines(filter: MachineFilter): Promise<MachinePage> {
    if (filter.machineCodes && filter.machineCodes.length === 0) {
      return { items: [], total: 0 };
    }
    const [machines, total] = await this.machines.findAndCount({
      where: {
        ...(filter.organizationId ? { organizationId: filter.organizationId } : {}),
        ...(filter.machineCodes ? { machineCode: In(filter.machineCodes) } : {}),
      },
      order: { machineCode: 'ASC' },
      skip: filter.offset,
      take: filter.limit,
    });
    return { items: machines.map((machine) => this.toInfo(machine)), total };
  }
  async listOrdersForMachine(code: string): Promise<OrderInfo[]> {
    const machine = await this.getMachineByCode(code);
    if (!machine) {
      return [];
    }
    const seed = Number.parseInt(code.replace(/\D/g, '') || '0', 10);
    return Array.from({ length: ORDERS_PER_MACHINE }, (_, index) => {
      const product = PRODUCTS[(seed + index) % PRODUCTS.length];
      return {
        orderId: `ORD-${code}-${index + 1}`,
        machineCode: code,
        productName: product.name,
        amount: product.price,
        status: STATUSES[(seed + index) % STATUSES.length],
        createdAt: new Date(BASE_TIME - index * 3 * 60 * 60 * 1000).toISOString(),
      };
    });
  }

  private toInfo(machine: MachineReference): MachineInfo {
    return {
      machineCode: machine.machineCode,
      displayName: machine.displayName,
      location: machine.location,
      organizationId: machine.organizationId,
    };
  }
}

