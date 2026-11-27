import { z } from 'zod';

const env = z.object({
  APP_ORIGIN: z.url({ protocol: /^https?$/ }).default('http://localhost:5173')
    .transform((value) => new URL(value).origin),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3307),
  DB_NAME: z.string().min(1).default('vehicle_auction'),
  DB_USER: z.string().min(1).default('vehicle_auction'),
  DB_PASSWORD: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
}).parse(process.env);

export const config = {
  ...env,
  secureCookies: env.APP_ORIGIN.startsWith('https:'),
  googleEnabled: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
};
