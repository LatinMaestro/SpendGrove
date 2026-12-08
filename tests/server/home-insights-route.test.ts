import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/account/insights/route";

const mock = vi.hoisted(() => ({
  auth: vi.fn(),
  insights: vi.fn(),
  recent: vi.fn(),
}));
vi.mock("@/src/server/auth/current-user", () => ({ getCurrentUserContext: mock.auth }));
vi.mock("@/src/server/everyday-insights", () => ({
  getEverydayInsights: mock.insights,
  getRecentHomeTransactions: mock.recent,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mock.auth.mockResolvedValue({ userId: "test-account" });
  mock.insights.mockResolvedValue({ currentMonth: { key: "2026-12" } });
  mock.recent.mockResolvedValue([{ id: "test-row", description: "Fictional purchase" }]);
});

describe("private Home insights route", () => {
  it("keeps the existing insights contract for non-Home clients", async () => {
    const result = await GET(new Request("http://localhost/api/account/insights"));
    expect(await result.json()).toEqual({ ok: true, insights: { currentMonth: { key: "2026-12" } } });
    expect(mock.recent).not.toHaveBeenCalled();
  });

  it("adds scoped recent activity only for Home and disallows response caching", async () => {
    const result = await GET(new Request("http://localhost/api/account/insights?view=home&userId=not-the-owner"));
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(mock.recent).toHaveBeenCalledWith({ userId: "test-account" });
    expect(await result.json()).toMatchObject({ ok: true, insights: { recentTransactions: [{ id: "test-row" }] } });
  });

  it("does not read activity when Clerk authentication fails", async () => {
    const error = new Error("private error");
    error.name = "CurrentUserAuthenticationError";
    mock.auth.mockRejectedValue(error);
    const result = await GET(new Request("http://localhost/api/account/insights?view=home"));
    expect(result.status).toBe(401);
    expect(await result.json()).toEqual({ ok: false, error: "Sign in to view everyday insights." });
    expect(mock.insights).not.toHaveBeenCalled();
    expect(mock.recent).not.toHaveBeenCalled();
  });
});
