import { z } from 'zod';

/**
 * Strict server-side coupon feature flag parser.
 * Only the exact string `'true'` enables coupons; unset, empty, or any other value defaults to false.
 */
export function parseCouponsEnabled(value: string | undefined): boolean {
  return value === 'true';
}

const RawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  STAGING_MODE: z.enum(['true', 'false']).default('false'),
  STAGING_ACCESS_PASSWORD: z.string().optional(),
  // 'false' serves only the API (no Vite dev server or static client). Used by API-only test servers.
  SERVE_CLIENT: z.enum(['true', 'false']).default('true'),
  // Requests per minute per client IP. Browser tests raise it: the Vite dev server serves ~140 modules per page load.
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(600),
  PORT: z.coerce.number().default(3000),
  REGION_POLICY_JSON: z.string().optional(),
  REGION_IP_COUNTRY_HEADER: z.string().optional(),
  REGION_IP_ANONYMIZED_HEADER: z.string().optional(),
  REGION_TRUSTED_PROXY_IPS: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  PUSH_ENABLED: z.enum(['true', 'false']).optional(),
  FCM_PROJECT_ID: z.string().optional(),
  FCM_ACCESS_TOKEN: z.string().optional(),
  APNS_TOPIC: z.string().optional(),
  APNS_PROVIDER_TOKEN: z.string().optional(),
  JWT_SECRET: z.string().optional(),
  JWT_ACCESS_TTL_SEC: z.coerce.number().default(900),
  JWT_REFRESH_TTL_SEC: z.coerce.number().default(2592000),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  ALLOW_DEMO_SEED: z.enum(['true', 'false']).default('false'),
  CORS_ALLOWLIST: z.string().optional(),
  PAYMENT_PROVIDER: z.enum(['sandbox', 'appstore', 'play', 'mixed']).default('sandbox'),
  PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  S3_PUBLIC_BASE_URL: z.string().optional(),
  S3_BUCKET_VISIBILITY: z.enum(['unknown', 'private', 'public']).default('unknown'),
  STORAGE_BACKUP_ENABLED: z.enum(['true', 'false']).default('false'),
  STORAGE_BACKUP_PREFIX: z.string().default('backups/storage'),
  SENTRY_DSN: z.string().optional(),
  // Bearer token for GET /metrics. Without it the endpoint is closed in production and open elsewhere.
  METRICS_TOKEN: z.string().min(24).optional(),
  SETTLEMENT_CRON_DISABLED: z.enum(['true', 'false']).default('false'),
  SETTLEMENT_TZ: z.string().default('Asia/Riyadh'),
  LOG_LEVEL: z.string().default('info'),
  STORAGE_BACKEND: z.enum(['json', 'postgres', 'auto']).default('auto'),
  // Read directly by state/jsonState.ts at import time; listed here so it is validated and documented.
  STORAGE_DATA_DIR: z.string().min(1).optional(),
  STORAGE_SNAPSHOT_KEEP: z.coerce.number().int().min(1).default(14),
  CONTENT_WORDLIST_PATH: z.string().min(1).optional(),
  // Off: the daily retention run only counts. On: it removes closed accounts' data that is past its period.
  ACCOUNT_RETENTION_PURGE_ENABLED: z.enum(['true', 'false']).default('false'),
  // Off by default: coupon template creation, grant issuance, and order redemption return 503.
  // Only the exact string 'true' enables coupons; unset, empty, or any other value defaults to false.
  COUPONS_ENABLED: z.string().optional().transform(parseCouponsEnabled),
});

export type AppEnv = z.infer<typeof RawEnvSchema>;
let cached: AppEnv | null = null;

export function loadEnv(): AppEnv {
  if (cached) return cached;
  const parsed = RawEnvSchema.safeParse(process.env);
  if (!parsed.success) throw new Error(parsed.error.message);
  const env = parsed.data;
  if (env.NODE_ENV === 'production') {
    const missing: string[] = [];
    if (!env.JWT_SECRET || env.JWT_SECRET.length < 64) missing.push('JWT_SECRET');
    if (!env.ADMIN_EMAIL) missing.push('ADMIN_EMAIL');
    if (!env.ADMIN_PASSWORD) missing.push('ADMIN_PASSWORD');
    if (env.ALLOW_DEMO_SEED === 'true') missing.push('ALLOW_DEMO_SEED=false');
    if (missing.length) throw new Error(`Missing production env: ${missing.join(', ')}`);
  }
  if (env.STAGING_MODE === 'true' && (env.NODE_ENV !== 'production' || !env.STAGING_ACCESS_PASSWORD || env.STAGING_ACCESS_PASSWORD.length < 24 || !env.REDIS_URL || env.ALLOW_DEMO_SEED !== 'false' || env.PAYMENT_PROVIDER !== 'sandbox' || env.SETTLEMENT_CRON_DISABLED !== 'true' || env.STORAGE_BACKEND !== 'json')) {
    throw new Error('Private staging requires production mode, staging password, isolated Redis/JSON, demo seed off, payments sandbox, settlement off');
  }
  cached = env;
  return env;
}

export function resolveJwtSecret(env: AppEnv): string {
  if (env.JWT_SECRET && env.JWT_SECRET.length >= 32) return env.JWT_SECRET;
  if (env.NODE_ENV === 'production') throw new Error('JWT_SECRET required');
  return 'dev-only-jwt-secret-change-me-in-env';
}
