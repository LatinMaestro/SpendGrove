import { describe, expect, it } from "vitest";
import { parseCsvDocument, scanCsvDocument } from "@/lib/csv-import";
import { defaultLikelyExistingDuplicatesToSkip, LIKELY_EXISTING_DUPLICATE_WARNING_CODE } from "@/lib/import-duplicate-scoring";
import {
  applyMerchantSuggestionsToRows,
  clearAutomaticallyAppliedCategories,
  createTransientImportReviewRows,
  isAutoAppliedImportCategory,
  updateImportReviewAction,
  updateImportReviewDetails,
} from "@/lib/import-review";
import { countRowsInNeedsReviewCategory } from "@/lib/import-review-readiness";
import { createManualTransaction } from "@/lib/manual-transactions";
import { getManualCategory, manualCategories } from "@/lib/manual-categories";
import { emptyLocalMerchantData, saveConfirmedMerchantRule, type LocalMerchantData } from "@/lib/merchant-rules";

function rows(lines: string[], merchantData?: LocalMerchantData) {
  const doc = parseCsvDocument(lines.join("\n"));
  const scan = scanCsvDocument(doc, { 0: "DATE", 1: "AMOUNT", 2: "DESCRIPTION" });
  return createTransientImportReviewRows(doc, scan.columns, scan.mapping, merchantData);
}

const exact = "01/09/2026,-2.50,TRANSLINK TICKETING QLD AUS Card xx4321 Value Date: 01/09/2026";
const gifts = manualCategories.find((category) => category.name === "Gifts")!.id;

describe("automatic review categories are limited to exact clear local matches", () => {
  it("marks only the exact synthetic Translink fare as automatically categorised without confirming or saving it", () => {
    const [fare, similar, pharmacy] = rows([
      exact,
      "02/09/2026,-2.50,TRANSLINK TICKETING PARTNER",
      "03/09/2026,-4.00,CHEMIST WAREHOUSE Fictional Town",
    ]);
    expect(getManualCategory(fare.categoryId)?.name).toBe("Public transport");
    expect(fare.description).toMatch(/^Translink Ticketing QLD AUS$/i);
    expect(isAutoAppliedImportCategory(fare)).toBe(true);
    expect(fare).toMatchObject({ reviewState: "AUTO_APPLIED_CATEGORY", suggestionSource: "KEYWORD", categoryConfirmed: false, action: "IMPORT" });
    expect(similar.reviewState).toBe("UNREVIEWED");
    expect(pharmacy.reviewState).toBe("UNREVIEWED");
  });

  it.each([
    "03/09/2026,-0.10,TRANSLINK TICKETING QLD AUS",
    "03/09/2026,0,TRANSLINK TICKETING QLD AUS",
    "03/09/2026,+6.50,TRANSLINK TICKETING QLD AUS",
    "03/09/2026,-2.50,PAYPAL * TRANSLINK TICKETING QLD AUS",
    "03/09/2026,-2.50,OSKO TRANSFER TO TRANSLINK TICKETING",
    "03/09/2026,-2.50,TRANSLINK TICKETING REFUND",
    "03/09/2026,-2.50,TRANSLINK TICKETING FEE",
    "03/09/2026,-2.50,TRANSLINK TICKETING GIFT CARD",
    "03/09/2026,-2.50,TRANSLINK TICKETING PAYROLL",
    "03/09/2026,-2.50,TRANSLINK",
    "not-a-date,-2.50,TRANSLINK TICKETING QLD AUS",
    "03/09/2026,no-amount,TRANSLINK TICKETING QLD AUS",
  ])("does not auto-apply for ineligible text, direction, hold, or structure: %s", (description) => {
    const result = rows([description, exact]);
    expect(result.some((row) => row.rowNumber === 1 && isAutoAppliedImportCategory(row))).toBe(false);
    expect(result.filter(isAutoAppliedImportCategory)).toHaveLength(1);
  });

  it("does not auto-apply an existing local rule or later local override", () => {
    const remembered = saveConfirmedMerchantRule(emptyLocalMerchantData(), {
      merchantName: "Translink", categoryId: gifts, now: new Date("2026-09-05T00:00:00Z"),
    });
    const [loaded] = rows([exact], remembered);
    expect(loaded).toMatchObject({ categoryId: gifts, reviewState: "UNREVIEWED", categoryConfirmed: false });
    const [after] = applyMerchantSuggestionsToRows(rows([exact]), remembered);
    expect(after).toMatchObject({ categoryId: gifts, reviewState: "UNREVIEWED", categoryConfirmed: false });
  });

  it("keeps duplicate detection, Skip and deliberate action override separate from automatic categorisation", () => {
    const [fare] = rows([exact]);
    const [existing] = createManualTransaction([], {
      type: "EXPENSE", amountInput: "2.50", date: "2026-09-01", description: fare.description,
      categoryId: fare.categoryId, notes: "", csvMatchHint: true,
    }, { id: "fictional-1", now: new Date("2026-09-01T00:00:00Z") });
    const [duplicate] = defaultLikelyExistingDuplicatesToSkip([fare], [{ ...existing, source: "IMPORTED", merchantName: "Translink" }]);
    expect(duplicate.action).toBe("SKIP");
    expect(isAutoAppliedImportCategory(duplicate)).toBe(false);
    expect(duplicate.warningCodes).toContain(LIKELY_EXISTING_DUPLICATE_WARNING_CODE);
    const [overridden] = updateImportReviewAction([duplicate], duplicate.id, "IMPORT");
    expect(overridden.action).toBe("IMPORT");
    expect(isAutoAppliedImportCategory(overridden)).toBe(false);
  });

  it("keeps a user rule ahead of an automatic category on a skipped duplicate", () => {
    const [fare] = rows([exact]);
    const skipped = { ...fare, action: "SKIP" as const, warningCodes: [LIKELY_EXISTING_DUPLICATE_WARNING_CODE] };
    const remembered = saveConfirmedMerchantRule(emptyLocalMerchantData(), {
      merchantName: "Translink", categoryId: gifts, now: new Date("2026-09-05T00:00:00Z"),
    });
    const [updated] = applyMerchantSuggestionsToRows([skipped], remembered);
    expect(updated).toMatchObject({ action: "SKIP", categoryId: gifts, reviewState: "UNREVIEWED", warningCodes: skipped.warningCodes });
    const [overridden] = updateImportReviewAction([updated], updated.id, "IMPORT");
    expect(overridden).toMatchObject({ action: "IMPORT", categoryId: gifts, warningCodes: skipped.warningCodes });
  });

  it("clears only still-automatic import rows, keeps cleared rows in review, and does not undo user choices", () => {
    const all = rows([exact, exact, exact, exact]);
    const chosen = updateImportReviewDetails(all, all[1].id, { merchantName: all[1].merchantName, categoryId: gifts });
    const skip = { ...chosen[2], action: "SKIP" as const, warningCodes: [LIKELY_EXISTING_DUPLICATE_WARNING_CODE] };
    const merge = { ...chosen[3], action: "MERGE" as const };
    const cleared = clearAutomaticallyAppliedCategories([chosen[0], chosen[1], skip, merge]);
    expect(cleared[0]).toMatchObject({ reviewState: "AUTO_CATEGORY_CLEARED", categoryConfirmed: false, action: "IMPORT" });
    expect(getManualCategory(cleared[0].categoryId)?.name).toBe("Needs review");
    expect(countRowsInNeedsReviewCategory(cleared.slice(0, 1))).toBe(1);
    expect(applyMerchantSuggestionsToRows(cleared, emptyLocalMerchantData())[0]).toBe(cleared[0]);
    expect(cleared.slice(1)).toEqual([chosen[1], skip, merge]);
    expect(isAutoAppliedImportCategory(skip)).toBe(false);
    expect(isAutoAppliedImportCategory(merge)).toBe(false);
  });
});
