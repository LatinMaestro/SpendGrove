import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const reports = readFileSync("app/reports/page.tsx", "utf8");
const nav = readFileSync("components/bottom-nav.tsx", "utf8");
const routePolicy = readFileSync("src/server/auth/route-policy.ts", "utf8");
const home = readFileSync("app/page.tsx", "utf8");
const settings = readFileSync("components/settings-panel.tsx", "utf8");

describe("Phase 8 Report Centre", () => {
  it("provides one authenticated responsive hub for existing report and export workflows", () => {
    expect(reports).toContain("<AppShell>");
    expect(reports).toContain('title="Reports"');
    expect(reports).toContain("Monthly activity");
    expect(reports).toContain("category totals");
    expect(reports).toContain("Regular payments");
    expect(reports).toContain("Budget performance");
    expect(reports).toContain("Loan repayment records");
    expect(reports).toContain("Property records");
    expect(reports).toContain("Import history");
    expect(reports).toContain("Full account export");
    expect(reports).toContain("divide-y divide-border");
    expect(reports).not.toContain("md:grid-cols-2");
  });

  it("keeps Reports discoverable without crowding the five approved primary destinations", () => {
    expect(nav).not.toContain('label: "Reports"');
    expect(nav.match(/label: "/g)).toHaveLength(5);
    expect(nav).toContain("grid-cols-5");
    expect(home).toContain('href="/reports"');
    expect(home).toContain("View reports");
    expect(settings).toContain('href="/reports"');
    expect(settings).toContain("Report Centre");
  });

  it("protects the route and keeps future or guarded functionality unavailable", () => {
    expect(routePolicy).toContain('"/reports"');
    expect(reports).toContain('href: "/reports/accountant-pack"');
    expect(reports).toContain('title: "Accountant pack"');
    expect(reports).not.toContain("BULK_OPERATIONS_RUNTIME_ENABLED");
    expect(reports).not.toContain("TRANSFER_LINK_RUNTIME_ENABLED");
    expect(reports).not.toContain("PropertyReportReview");
    expect(reports).not.toContain("fetch(");
    expect(reports).not.toContain("/api/");
  });

  it("uses neutral record-keeping language", () => {
    expect(reports).toContain("not tax advice");
    expect(reports).not.toMatch(/deductible|claimable|ATO-ready|tax saving|tax due|tax refund/i);
  });
});
