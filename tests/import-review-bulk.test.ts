import { describe, expect, it } from "vitest";
import { createTransientImportReviewRows, updateImportReviewDetails, type ImportReviewRow } from "@/lib/import-review";
import { parseCsvDocument, scanCsvDocument } from "@/lib/csv-import";
import { LIKELY_EXISTING_DUPLICATE_WARNING_CODE } from "@/lib/import-duplicate-scoring";
import { applyCategoryToMatchingMerchants, countApplySameMerchantMatches, undoLastApplySameMerchant } from "@/lib/import-review-bulk";
import { manualCategories } from "@/lib/manual-categories";

const categoryId = (name: string) => manualCategories.find((category) => category.name === name)!.id;
const reviewedCategoryId = categoryId("Dining out");
function row(id: string, overrides: Partial<ImportReviewRow> = {}): ImportReviewRow {
  return {
    id, rowNumber: 1, date: "2026-06-15", amountCents: -1250,
    description: "Blue Lantern Store North", merchantName: "Blue Lantern Store North",
    categoryId: categoryId("Needs review"), action: "IMPORT", warningCodes: [],
    suggestionSource: "FALLBACK", suggestionConfidence: "LOW", suggestionReason: "Choose a category manually.",
    categoryConfirmed: false, merchantEdited: false, reviewState: "UNREVIEWED", ...overrides,
  };
}

function fixture() {
  return [
    row("source", { categoryId: reviewedCategoryId, categoryConfirmed: true, reviewState: "MANUALLY_REVIEWED" }),
    row("matching", { merchantName: "BLUE   LANTERN Store North" }),
    row("matching-2", { amountCents: -2000 }),
    row("different-branch", { merchantName: "Blue Lantern Store South" }),
    row("credit", { amountCents: 2000 }),
    row("skipped", { action: "SKIP" }),
    row("merged", { action: "MERGE" }),
    row("confirmed", { categoryId: categoryId("Groceries"), categoryConfirmed: true, reviewState: "CONFIRMED_SUGGESTION" }),
    row("manual-edit", { categoryId: categoryId("Groceries"), reviewState: "MANUALLY_REVIEWED" }),
    row("already-batched", { categoryId: categoryId("Groceries"), categoryConfirmed: true, reviewState: "APPLIED_TO_MATCH" }),
    row("transfer-category", { categoryId: categoryId("Transfer") }),
    row("transfer-narration", { description: "Blue Lantern internal transfer" }),
    row("gateway-narration", { description: "PayPal * Blue Lantern" }),
    row("existing-duplicate", { warningCodes: [LIKELY_EXISTING_DUPLICATE_WARNING_CODE] }),
    row("invalid", { amountCents: 0 }),
  ];
}

describe("apply category to same merchant in this import only", () => {
  it("counts and applies only exact normalised, unreviewed rows in the same direction", () => {
    const rows = fixture();
    const snapshot = structuredClone(rows);
    expect(countApplySameMerchantMatches(rows, "source")).toBe(2);
    const result = applyCategoryToMatchingMerchants(rows, "source", [], 2);

    expect(result.affectedCount).toBe(2);
    expect(result.undo?.affectedRowIds).toEqual(["matching", "matching-2"]);
    expect(rows).toEqual(snapshot);
    expect(result.rows.filter((item) => item.reviewState === "APPLIED_TO_MATCH").map((item) => item.id)).toEqual(["matching", "matching-2", "already-batched"]);
    expect(result.rows.slice(3)).toEqual(rows.slice(3));
    expect(result.rows[1]).toMatchObject({ categoryId: reviewedCategoryId, categoryConfirmed: true, action: "IMPORT" });
  });

  it("refuses to apply if the displayed count has changed", () => {
    const rows = fixture().filter((item) => item.id !== "matching-2");
    expect(applyCategoryToMatchingMerchants(rows, "source", [], 2)).toEqual({ rows, affectedCount: 0, undo: null });
  });

  it("uses full parser-cleaned narration to distinguish merchants with the same POS short title", () => {
    const document = parseCsvDocument([
      "15/06/2026,-12.00,POS THE LITTLE GREEN CAFE",
      "16/06/2026,-20.00,POS THE LITTLE GREEN BOOKSHOP",
      "17/06/2026,-18.00,POS THE LITTLE GREEN CAFE",
    ].join("\n"));
    const scan = scanCsvDocument(document, { 0: "DATE", 1: "AMOUNT", 2: "DESCRIPTION" });
    const rows = createTransientImportReviewRows(document, scan.columns, scan.mapping);
    expect(rows).toHaveLength(3);
    expect(rows[0].merchantName).toBe(rows[1].merchantName);
    expect(rows[0].description).not.toBe(rows[1].description);
    expect(rows[0].description).toBe(rows[2].description);
    const reviewed = updateImportReviewDetails(rows, rows[0].id, { merchantName: rows[0].merchantName, categoryId: reviewedCategoryId });
    expect(countApplySameMerchantMatches(reviewed, reviewed[0].id)).toBe(1);
    const result = applyCategoryToMatchingMerchants(reviewed, reviewed[0].id, [], 1);
    expect(result.undo?.affectedRowIds).toEqual([reviewed[2].id]);
    expect(result.rows[1]).toBe(reviewed[1]);
    expect(undoLastApplySameMerchant(result.rows, result.undo)).toEqual(reviewed);
  });

  it("withholds rows with missing full descriptions even when the merchant matches", () => {
    const rows = fixture().map((item) => item.id === "source" || item.id === "matching" ? { ...item, description: " " } : item);
    expect(countApplySameMerchantMatches(rows, "source")).toBe(0);
  });

  it("will apply a confirmed income category only to other credits", () => {
    const incomeCategory = manualCategories.find((category) => category.type === "INCOME")!.id;
    const rows = [
      row("source", { amountCents: 1200, categoryId: incomeCategory, categoryConfirmed: true, reviewState: "MANUALLY_REVIEWED" }),
      row("refund", { amountCents: 100 }),
      row("debit"),
    ];
    const result = applyCategoryToMatchingMerchants(rows, "source", [], 1);
    expect(result.undo?.affectedRowIds).toEqual(["refund"]);
    expect(result.rows[1].categoryId).toBe(incomeCategory);
    expect(result.rows[2]).toBe(rows[2]);
  });

  it.each(["PAYPAL", "Stripe Blue Lantern", "Square Blue Lantern", "SQ * Blue Lantern", "BPAY Blue Lantern", "PayID Blue Lantern", "Afterpay", "Bank transfer", "Blue Lantern OSKO", "Payment"])("withholds ambiguous or gateway identity %s", (merchantName) => {
    const rows = [
      row("source", { merchantName, categoryId: reviewedCategoryId, categoryConfirmed: true, reviewState: "MANUALLY_REVIEWED" }),
      row("target", { merchantName }),
    ];
    expect(countApplySameMerchantMatches(rows, "source")).toBe(0);
    expect(applyCategoryToMatchingMerchants(rows, "source").rows).toBe(rows);
  });

  it("rejects unresolved, incompatible, skipped and merged source rows", () => {
    for (const override of [
      { categoryConfirmed: false }, { categoryId: categoryId("Needs review") },
      { amountCents: 1000 }, { action: "SKIP" as const }, { action: "MERGE" as const },
    ]) {
      const rows = fixture().map((item) => item.id === "source" ? { ...item, ...override } : item);
      expect(countApplySameMerchantMatches(rows, "source")).toBe(0);
    }
  });

  it("undoes only an unchanged batch category and preserves later manual edits, actions and property choices", () => {
    const rows = fixture();
    const applied = applyCategoryToMatchingMerchants(rows, "source");
    const changed = applied.rows.map((item) => item.id === "matching"
      ? { ...item, action: "SKIP" as const, propertyLinkPropertyId: "property-1" }
      : item.id === "matching-2"
        ? { ...item, categoryId: categoryId("Groceries"), reviewState: "MANUALLY_REVIEWED" as const }
        : item);
    const undone = undoLastApplySameMerchant(changed, applied.undo);

    expect(undone[1]).toMatchObject({ categoryId: categoryId("Needs review"), categoryConfirmed: false, reviewState: "UNREVIEWED", action: "SKIP", propertyLinkPropertyId: "property-1" });
    expect(undone[2]).toBe(changed[2]);
    expect(undone[0]).toBe(changed[0]);
    expect(undone.slice(3)).toEqual(changed.slice(3));
  });
});
