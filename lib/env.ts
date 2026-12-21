import { parseFaydaConfig, type FaydaConfig } from "./fayda/config";

export interface EnvConfig {
  DATABASE_URL: string;

  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;

  APP_BASE_URL: string;
  NODE_ENV: "development" | "production" | "test";

  CHAPA_SECRET_KEY: string;
  CHAPA_WEBHOOK_SECRET?: string;

  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;

  // Null while FAYDA_ENABLED is off. See lib/fayda/config.ts for the variables.
  fayda: FaydaConfig | null;
}

const REQUIRED_ENV_VARS: (keyof EnvConfig)[] = [
  "DATABASE_URL",
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "APP_BASE_URL",
  "CHAPA_SECRET_KEY",
];

const OPTIONAL_ENV_VARS: (keyof EnvConfig)[] = [
  "CHAPA_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
];

const DEFAULTS: Partial<EnvConfig> = {
  NODE_ENV: "development",
  EMAIL_FROM: "noreply@unishare.com",
};

const MIN_SECRET_LENGTH = 32;

type EnvSource = Record<string, string | undefined>;

export function validateEnv(source: EnvSource = process.env): EnvConfig {
  const missing: string[] = [];

  for (const key of REQUIRED_ENV_VARS) {
    if (!source[key]) {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables:\n${missing
        .map((key) => `  - ${key}`)
        .join("\n")}\n\n` +
        // prisma.config.ts imports this file, and the Prisma CLI reads only .env.
        `Add them to .env, which Next.js and the Prisma CLI both read. ` +
        `.env.local overrides .env for Next.js only.`,
    );
  }

  // A short or shared secret makes tokens guessable, or lets a refresh token
  // pass as an access token.
  for (const key of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"] as const) {
    if (source[key]!.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `${key} must be at least ${MIN_SECRET_LENGTH} characters long.`,
      );
    }
  }
  if (source.JWT_ACCESS_SECRET === source.JWT_REFRESH_SECRET) {
    throw new Error(
      "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different.",
    );
  }

  const config: EnvConfig = {
    DATABASE_URL: source.DATABASE_URL!,
    JWT_ACCESS_SECRET: source.JWT_ACCESS_SECRET!,
    JWT_REFRESH_SECRET: source.JWT_REFRESH_SECRET!,
    APP_BASE_URL: source.APP_BASE_URL!,
    CHAPA_SECRET_KEY: source.CHAPA_SECRET_KEY!,
    CHAPA_WEBHOOK_SECRET: source.CHAPA_WEBHOOK_SECRET,
    NODE_ENV: (source.NODE_ENV as EnvConfig["NODE_ENV"]) || "development",
    RESEND_API_KEY: source.RESEND_API_KEY,
    EMAIL_FROM: source.EMAIL_FROM || DEFAULTS.EMAIL_FROM,
    fayda: parseFaydaConfig(source),
  };

  return config;
}

export const env = validateEnv();

export function hasEnvVar(key: keyof EnvConfig): boolean {
  return !!env[key];
}

type EnvStatus = "set" | "missing" | "set (hidden)";

export function getEnvStatus(): Record<string, EnvStatus> {
  const status: Record<string, EnvStatus> = {};
  const sensitive = [
    "DATABASE_URL",
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
    "CHAPA_SECRET_KEY",
    "RESEND_API_KEY",
  ];

  for (const key of [...REQUIRED_ENV_VARS, ...OPTIONAL_ENV_VARS]) {
    if (!env[key]) {
      status[key] = "missing";
    } else {
      status[key] = sensitive.includes(key) ? "set (hidden)" : "set";
    }
  }

  return status;
}

export function printEnvStatus(): void {
  const status = getEnvStatus();
  console.log("Environment Variables Status:");
  console.log("─".repeat(40));
  for (const [key, value] of Object.entries(status)) {
    console.log(`  ${key}: ${value}`);
  }
  console.log("─".repeat(40));
}
