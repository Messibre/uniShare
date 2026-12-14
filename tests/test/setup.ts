import { vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.JWT_ACCESS_SECRET = "test-access-secret-0123456789abcdef";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-0123456789abcdef";
process.env.APP_BASE_URL = "http://localhost:3000";
process.env.CHAPA_SECRET_KEY = "CHASECK_TEST_test";
process.env.NEXT_PUBLIC_APP_BASE_URL = "http://localhost:3000";
process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = "demo";
// Rate-limit tests count requests in memory. Real Upstash credentials in the
// environment (as in CI) must not send test traffic to a shared Redis.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

// Mock console.error/warn to keep test output clean
vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});
