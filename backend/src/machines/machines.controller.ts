import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { Paginated } from '../common/pagination';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { User } from '../users/user.entity';
import { MachineInfo, OrderInfo } from './dashboard-data-provider';
import { ListMachinesQueryDto } from './list-machines-query.dto';
import { MachinesService } from './machines.service';

@Controller('machines')
@UseGuards(JwtAuthGuard)
export class MachinesController {
  constructor(private readonly machines: MachinesService) {}

  @Get()
  list(@CurrentUser() user: User, @Query() query: ListMachinesQueryDto): Promise<Paginated<MachineInfo>> {
    return this.machines.listVisible(user, query);
  }

  @Get(':code')
  get(@CurrentUser() user: User, @Param('code') code: string): Promise<MachineInfo> {
    return this.machines.getVisible(user, code);
  }

  @Get(':code/orders')
  orders(@CurrentUser() user: User, @Param('code') code: string): Promise<OrderInfo[]> {
    return this.machines.listOrders(user, code);
  }
}

