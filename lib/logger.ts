import pino from "pino";

const VALID_LEVELS = [
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
  "silent",
] as const;

const configuredLevel = process.env.LOG_LEVEL?.trim().toLowerCase();
const fallbackLevel = process.env.NODE_ENV === "production" ? "info" : "debug";

const LOG_LEVEL =
  configuredLevel && VALID_LEVELS.includes(configuredLevel as (typeof VALID_LEVELS)[number])
    ? configuredLevel
    : fallbackLevel;

// Personal data, credentials and provider payloads never reach the logs.
// Keys are matched at the top level and one level down.
const SENSITIVE_KEYS = [
  "to",
  "email",
  "phone",
  "phoneNumber",
  "password",
  "passwordHash",
  "token",
  "accessToken",
  "refreshToken",
  "authorization",
  "cookie",
  "cookies",
  "response",
  "payload",
  "body",
];
const REDACT_PATHS = [
  ...SENSITIVE_KEYS,
  ...SENSITIVE_KEYS.map((key) => `*.${key}`),
];

export function buildLogger(destination?: pino.DestinationStream) {
  return pino(
    {
      level: LOG_LEVEL,
      base: {
        env: process.env.NODE_ENV || "development",
        service: "unishare-api",
      },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: { paths: REDACT_PATHS, censor: "[redacted]" },
      transport:
        !destination && process.env.NODE_ENV !== "production"
          ? {
              target: "pino-pretty",
              options: {
                colorize: true,
                translateTime: true,
                ignore: "pid,hostname",
                singleLine: true,
              },
            }
          : undefined,
    },
    destination,
  );
}

export const logger = buildLogger();

export function createRequestLogger(req: Request) {
  const url = new URL(req.url);
  return logger.child({
    method: req.method,
    path: url.pathname,
    query: Object.fromEntries(url.searchParams.entries()),
  });
}
