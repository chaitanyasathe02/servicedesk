import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DASHBOARD_DATA_PROVIDER } from './dashboard-data-provider';
import { MachineReference } from './machine-reference.entity';
import { MachinesController } from './machines.controller';
import { MachinesService } from './machines.service';
import { MockDashboardDataProvider } from './mock-dashboard-data-provider';
import { RefillerMachineAssignment } from './refiller-machine-assignment.entity';

@Module({
  imports: [TypeOrmModule.forFeature([MachineReference, RefillerMachineAssignment])],
  controllers: [MachinesController],
  providers: [
    MachinesService,
    // Swap this binding when the real dashboard connection is ready.
    { provide: DASHBOARD_DATA_PROVIDER, useClass: MockDashboardDataProvider },
  ],
  exports: [MachinesService, DASHBOARD_DATA_PROVIDER],
})
export class MachinesModule {}
