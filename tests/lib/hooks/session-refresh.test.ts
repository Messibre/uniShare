import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/lib/stores/auth-store";

const mockFetch = vi.fn();
const mockResponse = ({ status = 200, json = {} }: { status?: number; json?: unknown }) => ({
  ok: status < 400,
  status,
  statusText: "",
  json: async () => json,
});

describe("a page load after the access token ran out", () => {
  const calls = () => mockFetch.mock.calls.map(([url]) => new URL(url as string).pathname);
  const expired = () => mockResponse({ status: 401, json: { error: "Unauthorized" } });

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal("fetch", mockFetch);
  });
  afterEach(() => useAuthStore.setState({ user: null, isAuthenticated: false }));

  it("refreshes the session for someone who was signed in", async () => {
    useAuthStore.setState({ isAuthenticated: true });
    mockFetch
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(mockResponse({}))
      .mockResolvedValueOnce(mockResponse({ json: { user: { id: "u1" } } }));

    await expect(apiClient("/auth/me")).resolves.toEqual({ user: { id: "u1" } });
    expect(calls()).toEqual(["/api/v1/auth/me", "/api/v1/auth/refresh", "/api/v1/auth/me"]);
  });

  it("asks nothing more for a visitor who was not signed in", async () => {
    useAuthStore.setState({ isAuthenticated: false });
    mockFetch.mockResolvedValueOnce(expired());

    await expect(apiClient("/auth/me")).rejects.toMatchObject({ status: 401 });
    expect(calls()).toEqual(["/api/v1/auth/me"]);
  });
});
