import { existsSync, readFileSync, statSync } from 'node:fs';

export type DatabaseSslOptions =
  | false
  | { rejectUnauthorized: true; ca: string };

export function getDatabaseSslOptions(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseSslOptions {
  const caPath = env.DB_SSL_CA_PATH?.trim();
  if (env.NODE_ENV !== 'production' && !caPath) {
    return false;
  }

  if (!caPath) {
    throw new Error(
      'DB_SSL_CA_PATH must be set when NODE_ENV is production.',
    );
  }

  if (!existsSync(caPath) || !statSync(caPath).isFile()) {
    throw new Error(`DB_SSL_CA_PATH does not point to a file: ${caPath}`);
  }

  return {
    rejectUnauthorized: true,
    ca: readFileSync(caPath, 'utf8'),
  };
}
