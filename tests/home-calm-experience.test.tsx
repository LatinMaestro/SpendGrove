import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EverydayInsights, HomeMonthlyOverview } from "@/components/everyday-insights";

const dependencies = vi.hoisted(() => ({
  clerk: { isLoaded: true, isSignedIn: true, user: { id: "test-account" } },
  userSettings: { isReady: true, settings: { onboardingComplete: true } },
}));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => dependencies.clerk,
  SignInButton: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/settings-provider", () => ({ useUserSettings: () => dependencies.userSettings }));

const empty: React.ComponentProps<typeof HomeMonthlyOverview>["snapshot"] = {
  currentMonth: { label: "December 2026", spendCents: 0 },
  trend: { direction: "NO_PREVIOUS", differenceCents: 0 },
  recentTransactions: [],
  categories: [],
  budgets: [],
  recurring: [],
};

const home = (snapshot: typeof empty, showSetup = false) => renderToStaticMarkup(<HomeMonthlyOverview snapshot={snapshot} showSetup={showSetup} />);
const nav = (html: string) => Array.from(html.matchAll(/<a\b[^>]*class="([^"]+)"[^>]*href="([^"]+)"/g), ([, classes, url]) => ({ primary: classes.includes("bg-brand-evergreen"), url }));

beforeEach(() => { vi.stubGlobal("React", React); });
afterEach(() => {
  vi.unstubAllGlobals();
  dependencies.userSettings.isReady = true;
  dependencies.userSettings.settings.onboardingComplete = true;
  dependencies.clerk.isSignedIn = true;
});

describe("Home only emphasizes the next action", () => {
  it("gives a genuine empty account one primary Import link, and a quieter manual path", () => {
    const html = home(empty);
    expect(nav(html)).toEqual([{ primary: true, url: "/import" }, { primary: false, url: "/transactions?action=add" }]);
    expect(html).toContain("No transactions yet");
    expect(html).not.toMatch(/<details|Everyday spending|Regular payments|Recent transactions|Create budget/);
  });

  it("gives a populated month one primary Add link, caps recent activity at three, and uses a closed details panel", () => {
    const html = home({
      ...empty,
      currentMonth: { ...empty.currentMonth, spendCents: 8120 },
      trend: { direction: "DOWN", differenceCents: -2000 },
      recentTransactions: [1, 2, 3, 4].map((id) => ({ id: String(id), date: "2026-12-08", description: "Fictional row " + id, amountCents: -1220 })),
      budgets: [{ id: "b", categoryLabel: "Groceries", amountCents: 10000, spentCents: 8120, remainingCents: 1880 }],
    });
    expect(nav(html).filter((link) => link.primary)).toEqual([{ primary: true, url: "/transactions?action=add" }]);
    expect(html).toContain("$81.20");
    expect(html).toContain("Fictional row 3");
    expect(html).not.toMatch(/Fictional row 4|Import CSV|Regular payments|<details[^>]+open/);
    expect(html).toContain('href="/budgets"');
  });

  it("does not call an account with an older or income-only row empty", () => {
    const html = home({
      ...empty,
      recentTransactions: [{ id: "income", date: "2026-11-15", description: "Fictional deposit", amountCents: 20000 }],
    });
    expect(html).toContain("Everyday spending");
    expect(html).toContain("Fictional deposit");
    expect(html).not.toContain("No transactions yet");
  });

  it("loads the account instead of gating on setup when browser settings reset", () => {
    dependencies.userSettings.isReady = false;
    dependencies.userSettings.settings.onboardingComplete = false;
    const beforeLocalRead = renderToStaticMarkup(<EverydayInsights accountPersistenceAvailable />);
    expect(beforeLocalRead).toContain("Loading this month");
    dependencies.userSettings.isReady = true;
    const afterLocalRead = renderToStaticMarkup(<EverydayInsights accountPersistenceAvailable />);
    expect(afterLocalRead).toContain("Loading this month");
    expect(nav(afterLocalRead)).toEqual([]);

    const loaded = home({
      ...empty,
      currentMonth: { ...empty.currentMonth, spendCents: 8120 },
      recentTransactions: [{ id: "row", date: "2026-12-08", description: "Fictional purchase", amountCents: -8120 }],
    }, true);
    expect(loaded).toContain("Everyday spending");
    expect(loaded).toContain("$81.20");
    expect(loaded).toContain("Fictional purchase");
    expect(nav(loaded).filter((link) => link.primary)).toEqual([{ primary: true, url: "/transactions?action=add" }]);
    expect(nav(loaded)).toContainEqual({ primary: false, url: "/onboarding" });
    expect(loaded.indexOf("Fictional purchase")).toBeLessThan(loaded.indexOf("Finish setting up SpendGrove"));
  });

  it("does not show a stale monthly summary when account storage is unavailable", () => {
    const html = renderToStaticMarkup(<EverydayInsights accountPersistenceAvailable={false} />);
    expect(html).toContain("Account records are unavailable");
    expect(html).not.toMatch(/Import CSV|No transactions yet/);
  });
});
