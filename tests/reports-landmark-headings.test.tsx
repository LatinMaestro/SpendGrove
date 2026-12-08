import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("../components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => React.createElement("main", null, children),
}));

import ReportsPage from "../app/reports/page";

const groups = [
  {
    heading: "Monthly",
    id: "monthly-reports-heading",
    links: [
      ["/transactions", "Monthly activity"],
      ["/budgets", "Budget performance"],
      ["/regular-payments", "Regular payments"],
    ],
  },
  {
    heading: "Financial year",
    id: "financial-year-reports-heading",
    links: [
      ["/reports/properties", "Property records"],
      ["/reports/loans", "Loan repayment records"],
      ["/reports/accountant-pack", "Accountant pack"],
    ],
  },
  {
    heading: "Other records",
    id: "other-records-heading",
    links: [
      ["/import", "Import history"],
      ["/settings#data-and-privacy-heading", "Full account export"],
    ],
  },
];

it("renders grouped compact rows and keeps each distinct report destination keyboard reachable", () => {
  vi.stubGlobal("React", React);
  try {
    const html = renderToStaticMarkup(React.createElement(ReportsPage));
    const sections = [...html.matchAll(/<section[^>]+aria-labelledby="([^"]+)"[^>]*>([\s\S]*?)<\/section>/gu)];
    expect(sections.map((section) => section[1])).toEqual(groups.map(({ id }) => id));
    const allHrefs: string[] = [];

    groups.forEach(({ heading, id, links }, index) => {
      const body = sections[index]![2]!;
      expect(body).toMatch(new RegExp('<h2[^>]* id="' + id + '"[^>]*>' + heading + '</h2>', "u"));
      expect(html.match(new RegExp(' id="' + id + '"', "gu"))).toHaveLength(1);
      expect(body).toContain("<ul");
      expect(body.match(/<li\b/gu)).toHaveLength(links.length);
      const rendered = [...body.matchAll(/<a\b([^>]*)href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gu)];
      expect(rendered).toHaveLength(links.length);
      rendered.forEach(([, attributes, href, content], linkIndex) => {
        expect(href).toBe(links[linkIndex]![0]);
        expect(content).toContain(links[linkIndex]![1]);
        expect(attributes).toContain("focus-visible:outline-2");
        expect(attributes).not.toContain("tabindex");
        allHrefs.push(href!);
      });
    });

    expect(new Set(allHrefs).size).toBe(8);
    expect(html).not.toContain("<button");
  } finally {
    vi.unstubAllGlobals();
  }
});
