import { DataSource } from 'typeorm';
import { join } from 'node:path';
import * as dotenv from 'dotenv';
import { getDatabaseSslOptions } from './helper';

dotenv.config();

// Used by TypeORM CLI only — not imported by NestJS
export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT, 10) || 5432,
  username: process.env.DB_USERNAME || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'nexus',
  ssl: getDatabaseSslOptions(),
  entities: [join(__dirname, '..', '**', '*.entity{.ts,.js}')],
  migrations: [join(__dirname, 'migrations', '*{.ts,.js}')],
  synchronize: false,
  migrationsRun: false,
  migrationsTransactionMode: 'all',
});
