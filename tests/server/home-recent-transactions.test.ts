import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { getRecentHomeTransactions } from "@/src/server/everyday-insights";

describe("Home recent account transactions", () => {
  const context = { userId: "test-owner", provider: "clerk" as const, providerUserId: "test-identity", isStub: false as const };

  it("reads at most three active owned non-parent rows in deterministic order, selecting only what Home displays", async () => {
    const findMany = vi.fn().mockResolvedValue([
      { id: "row-1", date: new Date("2026-12-08T00:00:00.000Z"), description: "Fictional purchase", amountCents: -500 },
    ]);
    const prisma = { transaction: { findMany } } as unknown as Pick<PrismaClient, "transaction">;

    expect(await getRecentHomeTransactions(context, prisma)).toEqual([
      { id: "row-1", date: "2026-12-08", description: "Fictional purchase", amountCents: -500 },
    ]);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: "test-owner", status: "ACTIVE", deletedAt: null, splitRole: { not: "PARENT" } },
      orderBy: [{ date: "desc" }, { updatedAt: "desc" }, { id: "desc" }],
      take: 3,
      select: { id: true, date: true, description: true, amountCents: true },
    });
  });

  it("fails before touching the store without user context", async () => {
    const findMany = vi.fn();
    const prisma = { transaction: { findMany } } as unknown as Pick<PrismaClient, "transaction">;
    await expect(getRecentHomeTransactions(null, prisma)).rejects.toThrow("Authenticated user context");
    expect(findMany).not.toHaveBeenCalled();
  });
});
