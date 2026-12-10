import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { resolve } from 'path';
import { AssignmentsModule } from './assignments/assignments.module';
import { AuthModule } from './auth/auth.module';
import { MachinesModule } from './machines/machines.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { TicketsModule } from './tickets/tickets.module';
import { UsersModule } from './users/users.module';
import { AppEnv, validateEnv } from './config/env.validation';
import { buildTypeOrmOptions } from './database/typeorm-options';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: resolve(__dirname, '../../.env'),
      validate: validateEnv,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) =>
        buildTypeOrmOptions({
          host: config.get('MYSQL_HOST', { infer: true }),
          port: config.get('MYSQL_PORT', { infer: true }),
          username: config.get('MYSQL_USER', { infer: true }),
          password: config.get('MYSQL_PASSWORD', { infer: true }),
          database: config.get('MYSQL_DATABASE', { infer: true }),
          allowPublicKeyRetrieval: config.get('MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL', { infer: true }),
        }),
    }),
    AuthModule,
    OrganizationsModule,
    UsersModule,
    MachinesModule,
    AssignmentsModule,
    TicketsModule,
  ],
})
export class AppModule {}
