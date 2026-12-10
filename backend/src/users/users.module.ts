import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Organization } from '../organizations/organization.entity';
import { TicketsModule } from '../tickets/tickets.module';
import { User } from './user.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, Organization]), TicketsModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
