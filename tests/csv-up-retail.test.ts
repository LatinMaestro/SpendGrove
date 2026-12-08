import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsvDocument, scanCsvDocument } from "@/lib/csv-import";
import { createTransientImportReviewRows } from "@/lib/import-review";

const fixture = readFileSync(new URL("../sample-data/synthetic/up-everyday.csv", import.meta.url), "utf8");
const scan = (value = fixture) => scanCsvDocument(parseCsvDocument(value));

describe("Up published retail transaction export mapping", () => {
  it("uses the local transaction date, signed Total (AUD) and quoted Description", () => {
    const parsed = scan();
    expect(parsed.profile).toMatchObject({ profileId: "up-everyday-v1", bankName: "Up", requiresManualMapping: false });
    expect(parsed.mapping).toEqual({
      0: "DATE", 1: "PRIVATE", 2: "IGNORE", 3: "IGNORE", 4: "DESCRIPTION",
      5: "IGNORE", 6: "IGNORE", 7: "IGNORE", 8: "IGNORE", 9: "IGNORE",
      10: "IGNORE", 11: "IGNORE", 12: "AMOUNT", 13: "IGNORE", 14: "IGNORE",
    });
    expect(parsed.mappingIssues).toEqual([]);
    expect(parsed.previewRows.map((row) => [row.date, row.amountCents, row.description])).toEqual([
      ["2026-07-17", -2200, "Fictional Cafe, Test Market"],
      ["2026-07-18", 125000, "Fictional incoming payment"],
      ["2026-07-19", -25, "Fictional round-up"],
    ]);
    expect(parsed.detectedDateFormats).toEqual(["YYYY-MM-DD", "DD/MM/YYYY"]);
    expect(JSON.stringify(parsed.previewRows)).not.toMatch(/00000111|000-111|Fictional Name|test, travel/);

    const reviewed = createTransientImportReviewRows(parseCsvDocument(fixture), parsed.columns, parsed.mapping);
    expect(reviewed.map((row) => row.amountCents)).toEqual([-2200, 125000, -25]);
    expect(reviewed.every((row) => !row.categoryConfirmed && row.reviewState === "UNREVIEWED")).toBe(true);
  });

  it("does not guess the amount when Total (AUD) is missing or duplicated", () => {
    for (const alternative of ["Total", "Subtotal (Transaction Currency)", "Total (AUD),Total (AUD)"]) {
      const revised = alternative.includes(",")
        ? fixture.replace("Total (AUD),Payment Method", alternative + ",Payment Method").replace(",-22.00,,", ",-22.00,-99.00,,").replace(",1250.00,Osko,", ",1250.00,1250.00,Osko,").replace(",-0.25,,", ",-0.25,-0.25,,")
        : fixture.replace("Total (AUD),Payment Method", alternative + ",Payment Method");
      const parsed = scan(revised);
      expect(parsed.profile.profileId).not.toBe("up-everyday-v1");
      expect(parsed.profile.requiresManualMapping).toBe(true);
      expect(parsed.mappingIssues).toContain("Choose a transaction amount column, or both money-out and money-in columns.");
      expect(parsed.previewRows.every((row) => row.amountCents === null)).toBe(true);
    }
  });

  it("rejects manually choosing a different amount column, even with a complete Up export", () => {
    const doc = parseCsvDocument(fixture);
    const base = scanCsvDocument(doc);
    for (const index of [7, 9, 10, 11]) {
      const mapping = { ...base.mapping, 12: "IGNORE" as const, [index]: "AMOUNT" as const };
      const revised = scanCsvDocument(doc, mapping);
      expect(revised.mappingIssues).toContain("For an Up export, use Total (AUD) for the transaction amount.");
      expect(revised.previewRows.every((row) => row.amountCents === null)).toBe(true);
      expect(() => createTransientImportReviewRows(doc, revised.columns, mapping)).toThrow(/Complete the required column mapping/);
    }
    const missing = parseCsvDocument(fixture.replace("Total (AUD),Payment Method", "Alternative total,Payment Method"));
    const manual = scanCsvDocument(missing, { 0: "DATE", 4: "DESCRIPTION", 9: "AMOUNT" });
    expect(manual.mappingIssues).toContain("Export the transactions from Up again with one Total (AUD) column.");
    expect(manual.previewRows.every((row) => row.amountCents === null)).toBe(true);
  });

  it("warns on unsupported clock text or missing net amounts instead of treating Settled Date or Subtotal as the value", () => {
    const parsed = scan(fixture
      .replace("2026-07-17T00:30:00+10:00", "2026-07-17T26:30:00+10:00")
      .replace(",-22.00,,", ",,,"));
    expect(parsed.previewRows[0]).toMatchObject({
      date: null, amountCents: null, warningCodes: ["DATE_NEEDS_MAPPING", "AMOUNT_NEEDS_MAPPING"],
    });
    expect(parsed.previewRows[1]).toMatchObject({ date: "2026-07-18", amountCents: 125000 });
  });
});
