import { z } from 'zod';

/**
 * Typed, validated build-time configuration (FRONTEND_STRUCTURE.md §22). Every value is public:
 * it is embedded in the bundle. A production or staging build must name the API, the site URL and
 * the environment itself; development falls back to defaults that work with the Vite proxy.
 */
const absoluteUrlOrPath = z
  .string()
  .trim()
  .min(1)
  .refine((value) => value.startsWith('/') || URL.canParse(value), {
    message: 'Must be an absolute URL or a path that starts with "/".',
  })
  .transform((value) => value.replace(/\/+$/, ''));

const APP_ENVS = ['development', 'staging', 'production'] as const;

const shape = {
  VITE_APP_ENV: z.enum(APP_ENVS),
  VITE_API_BASE_URL: absoluteUrlOrPath,
  VITE_SITE_URL: z.url().transform((value) => value.replace(/\/+$/, '')),
  VITE_DEFAULT_PAGE_SIZE: z.coerce.number().int().min(1).max(100).default(30),
};

const StrictSchema = z.object(shape);
const DevelopmentSchema = z.object({
  ...shape,
  VITE_APP_ENV: shape.VITE_APP_ENV.default('development'),
  VITE_API_BASE_URL: absoluteUrlOrPath.default('/api/v1'),
  VITE_SITE_URL: shape.VITE_SITE_URL.default('http://localhost:5174'),
});

export type AppEnv = (typeof APP_ENVS)[number];

export type Env = {
  appEnv: AppEnv;
  apiBaseUrl: string;
  siteUrl: string;
  defaultPageSize: number;
};

export class EnvError extends Error {
  constructor(problems: readonly string[]) {
    super(`Invalid admin panel configuration:\n${problems.map((p) => `- ${p}`).join('\n')}`);
    this.name = 'EnvError';
  }
}

/** Empty strings count as "not set", as they do in a shell. */
function withoutBlanks(raw: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(raw).filter(([, value]) => !(typeof value === 'string' && value.trim() === '')),
  );
}

export function parseEnv(raw: Record<string, unknown>, options: { strict: boolean }): Env {
  const schema = options.strict ? StrictSchema : DevelopmentSchema;
  const result = schema.safeParse(withoutBlanks(raw));
  if (!result.success) {
    throw new EnvError(
      result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    );
  }
  return {
    appEnv: result.data.VITE_APP_ENV,
    apiBaseUrl: result.data.VITE_API_BASE_URL,
    siteUrl: result.data.VITE_SITE_URL,
    defaultPageSize: result.data.VITE_DEFAULT_PAGE_SIZE,
  };
}

export const env: Env = parseEnv(import.meta.env, { strict: import.meta.env.PROD });
