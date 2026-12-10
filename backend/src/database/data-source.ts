import 'reflect-metadata';
import { config } from 'dotenv';
import { resolve } from 'path';
import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.validation';
import { buildTypeOrmOptions } from './typeorm-options';

// Used by the TypeORM CLI (migrations) and the seed script.
config({ path: resolve(__dirname, '../../../.env') });
const env = validateEnv(process.env);

export default new DataSource(
  buildTypeOrmOptions({
    host: env.MYSQL_HOST,
    port: env.MYSQL_PORT,
    username: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
    allowPublicKeyRetrieval: env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL,
  }),
);
