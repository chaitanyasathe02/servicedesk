import { join } from 'path';
import { DataSourceOptions } from 'typeorm';
import { RefreshToken } from '../auth/refresh-token.entity';
import { MachineReference } from '../machines/machine-reference.entity';
import { RefillerMachineAssignment } from '../machines/refiller-machine-assignment.entity';
import { Organization } from '../organizations/organization.entity';
import { User } from '../users/user.entity';

export const ENTITIES = [Organization, User, RefreshToken, MachineReference, RefillerMachineAssignment];

export interface DatabaseSettings {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  allowPublicKeyRetrieval: boolean;
}

export function buildTypeOrmOptions(settings: DatabaseSettings): DataSourceOptions {
  const { allowPublicKeyRetrieval, ...connection } = settings;
  return {
    type: 'mysql',
    ...connection,
    // Local Docker only. Production must connect over TLS instead.
    extra: { allowPublicKeyRetrieval },
    entities: ENTITIES,
    migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
    synchronize: false,
    charset: 'utf8mb4_unicode_ci',
    timezone: 'Z',
  };
}
