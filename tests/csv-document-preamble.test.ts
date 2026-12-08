import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parseCsvDocument, scanCsvDocument } from "@/lib/csv-import";
import { createTransientImportReviewRows } from "@/lib/import-review";
import { createTransientImportReviewSourceDetails } from "@/lib/import-review-source-details";

const fixture = () => readFile(new URL("../sample-data/synthetic/documented-generic-balance-preamble.csv", import.meta.url), "utf8");

describe("documented generic CSV balance preamble", () => {
  it("omits only balance summaries, maps the narrative field, and retains matching review record numbers", async () => {
    const document = parseCsvDocument(await fixture());
    const scan = scanCsvDocument(document);
    expect(document.leadingBalanceRecords).toBe(2);
    expect(scan.parsedRowCount).toBe(2);
    expect(scan.warningCodes).toContain("BALANCE_PREAMBLE_IGNORED");
    expect(scan.profile).toMatchObject({ profileId: "generic-transaction-v1", requiresManualMapping: true });
    expect(scan.mapping).toEqual({ 0: "DATE", 1: "AMOUNT", 2: "DESCRIPTION", 3: "IGNORE" });
    expect(scan.previewRows).toMatchObject([
      { rowNumber: 4, date: "2026-11-07", amountCents: -1175, description: expect.stringMatching(/fictional bakery/i) },
      { rowNumber: 5, date: "2026-11-08", amountCents: 2250 },
    ]);
    const rows = createTransientImportReviewRows(document, scan.columns, scan.mapping);
    const details = createTransientImportReviewSourceDetails(document, scan.columns, scan.mapping);
    expect(rows.map((row) => row.rowNumber)).toEqual([4, 5]);
    expect(Object.keys(details)).toEqual(["4", "5"]);
    expect(JSON.stringify(details)).not.toMatch(/SYNTHETIC ONLY|780\.00|788\.25/);
    expect(details[4].fields).toContainEqual({ label: "Reference", value: "Fictional bakery, test location" });
  });

  it("does not discard a real leading transaction even with a balance-like narration", () => {
    const csv = [
      "07/11/2026,-3.00,Current Balance for account fictional,800.00",
      "07/11/2026,-4.00,Fictional purchase,796.00",
    ].join("\n");
    const document = parseCsvDocument(csv);
    expect(document).toMatchObject({ hasHeader: false, rows: expect.arrayContaining([expect.arrayContaining(["-3.00"])]) });
    expect(document.leadingBalanceRecords).toBeUndefined();
  });

  it("does not guess when the next header does not match, or duplicate summary markers are present", async () => {
    const source = await fixture();
    for (const csv of [source.replace("Reference, Balance", "Something else, Balance"), source.replace("Available Balance", "Current Balance")]) {
      const document = parseCsvDocument(csv);
      expect(document.leadingBalanceRecords).toBeUndefined();
      expect(document.rows).toHaveLength(5);
    }
  });

  it("rejects a file with exact summaries and header but no transactions", async () => {
    const prefix = (await fixture()).split("\r\n").slice(0, 3).join("\r\n");
    expect(() => parseCsvDocument(prefix)).toThrow("at least one data row");
  });
});
