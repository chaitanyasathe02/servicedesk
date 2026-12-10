export interface AppEnv {
  MYSQL_HOST: string;
  MYSQL_PORT: number;
  MYSQL_USER: string;
  MYSQL_PASSWORD: string;
  MYSQL_DATABASE: string;
  MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL: boolean;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  CORS_ORIGIN: string;
  PORT: number;
  THROTTLE_LIMIT: number;
  BCRYPT_ROUNDS: number;
  NODE_ENV: string;
  SEED_PASSWORD: string;
}

const REQUIRED = [
  'MYSQL_HOST',
  'MYSQL_PORT',
  'MYSQL_USER',
  'MYSQL_PASSWORD',
  'MYSQL_DATABASE',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'CORS_ORIGIN',
  'PORT',
] as const;

function requiredText(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing environment variable ${key}`);
  }
  return value;
}

function requiredPort(input: Record<string, unknown>, key: string): number {
  const value = Number(input[key]);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${key} must be a positive integer`);
  }
  return value;
}

export function validateEnv(input: Record<string, unknown>): AppEnv {
  const missing = REQUIRED.filter((key) => {
    const value = input[key];
    return value === undefined || value === null || String(value).trim() === '';
  });
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }

  const accessSecret = requiredText(input, 'JWT_ACCESS_SECRET');
  const refreshSecret = requiredText(input, 'JWT_REFRESH_SECRET');
  if (accessSecret.length < 16 || refreshSecret.length < 16) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be at least 16 characters');
  }

  const throttle = input.THROTTLE_LIMIT === undefined || input.THROTTLE_LIMIT === ''
    ? 5
    : Number(input.THROTTLE_LIMIT);
  if (!Number.isInteger(throttle) || throttle <= 0) {
    throw new Error('THROTTLE_LIMIT must be a positive integer');
  }

  const rounds = input.BCRYPT_ROUNDS === undefined || input.BCRYPT_ROUNDS === ''
    ? 12
    : Number(input.BCRYPT_ROUNDS);
  if (!Number.isInteger(rounds) || rounds < 4 || rounds > 15) {
    throw new Error('BCRYPT_ROUNDS must be an integer from 4 to 15');
  }

  return {
    MYSQL_HOST: requiredText(input, 'MYSQL_HOST'),
    MYSQL_PORT: requiredPort(input, 'MYSQL_PORT'),
    MYSQL_USER: requiredText(input, 'MYSQL_USER'),
    MYSQL_PASSWORD: requiredText(input, 'MYSQL_PASSWORD'),
    MYSQL_DATABASE: requiredText(input, 'MYSQL_DATABASE'),
    MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL: input.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
    JWT_ACCESS_SECRET: accessSecret,
    JWT_REFRESH_SECRET: refreshSecret,
    CORS_ORIGIN: requiredText(input, 'CORS_ORIGIN'),
    PORT: requiredPort(input, 'PORT'),
    THROTTLE_LIMIT: throttle,
    BCRYPT_ROUNDS: rounds,
    NODE_ENV: input.NODE_ENV ? String(input.NODE_ENV) : 'development',
    SEED_PASSWORD: input.SEED_PASSWORD ? String(input.SEED_PASSWORD) : '',
  };
}
