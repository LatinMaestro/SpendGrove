import { describe, expect, it } from "vitest";
import { parseCsvDocument, scanCsvDocument } from "@/lib/csv-import";
import { createTransientImportReviewRows } from "@/lib/import-review";
import { suggestImportReviewCategory } from "@/lib/import-category-suggestions";
import { getManualCategory, manualCategories } from "@/lib/manual-categories";
import { emptyLocalMerchantData, saveConfirmedMerchantRule } from "@/lib/merchant-rules";

function classify(merchant: string, amount = -1250, description = merchant) {
  const suggestion = suggestImportReviewCategory(merchant, emptyLocalMerchantData(), description, amount);
  return { ...suggestion, category: getManualCategory(suggestion.categoryId)?.name };
}

describe("starter suggestions for Australian statement imports", () => {
  it.each([
    ["VISA CARD PURCHASE CHEMISTWAREHOUSE Fictional Suburb", "Chemist Warehouse", "Health / pharmacy"],
    ["PRICELINE PHARMACY Fictional City", "Priceline Pharmacy", "Health / pharmacy"],
    ["EFTPOS Terry White Chemmart fictional store", "TerryWhite Chemmart", "Health / pharmacy"],
    ["HARRIS FARM MARKETS Fictional Arcade", "Harris Farm Markets", "Groceries"],
    ["FOODWORKS FICTIONAL MALL", "FoodWorks", "Groceries"],
    ["POS PETBARN Fictional Shopping Centre", "Petbarn", "Pets"],
    ["PETSTOCK ONLINE", "Petstock", "Pets"],
    ["MYKI TOP-UP ONLINE", "myki", "Public transport"],
    ["OPAL TOP UP Fictional Station", "Opal", "Public transport"],
    ["DIRECT DEBIT KAYO SPORTS monthly", "Kayo Sports", "Streaming / subscriptions"],
  ])("offers only a reviewable suggestion for %s", (description, merchantName, category) => {
    expect(classify(description)).toMatchObject({ merchantName, category, source: "KEYWORD", confidence: "MEDIUM", requiresReview: true });
  });

  it.each([
    "PayPal *Petbarn", "SQ *PAYMENT", "SQ *PETBARN", "AFTERPAY *CHEMIST WAREHOUSE",
    "STRIPE Fictional payment", "PETSTOCK via Klarna", "BPay FoodWorks", "PayID to Petbarn",
    "EFTPOS OPAL JEWELLERY", "CHEMIST BILLING", "PRICELINE Online", "SUBURBAN PETSTOCKISTS",
    "WAREHOUSE REFUND", "GIFT CARD FOODWORKS", "PETBARN GIFT CARD", "PETBARN GIFT-CARD",
  ])("does not guess the category from %s", (description) => {
    expect(classify(description)).toMatchObject({ category: "Needs review", source: "FALLBACK", requiresReview: true });
  });

  it("does not turn a cleaned merchant title into proof of who a processor paid", () => {
    expect(classify("Petbarn", -1250, "PAYPAL *PETBARN")).toMatchObject({ category: "Needs review", source: "FALLBACK", requiresReview: true });
  });

  it("does not turn payroll or refunds into merchant spending", () => {
    expect(classify("PETBARN PAYROLL", -1250)).toMatchObject({ category: "Needs review", requiresReview: true });
    expect(classify("PETBARN PAYROLL", 1250)).toMatchObject({ category: "Salary / wages", requiresReview: true });
    expect(classify("CHEMIST WAREHOUSE", 1250)).toMatchObject({ category: "Other income", source: "FALLBACK", requiresReview: true });
  });

  it("carries the conservative suggestions through CSV parsing without approving any row", () => {
    const document = parseCsvDocument([
      "01/12/2026,-15.25,VISA CARD PURCHASE CHEMISTWAREHOUSE Fictional Town",
      "02/12/2026,-19.00,PETBARN GIFT CARD",
      "03/12/2026,-4.00,MYKI TOP-UP FICTIONAL LINE",
      "04/12/2026,-14.00,SQ *PETBARN",
    ].join("\n"));
    const scan = scanCsvDocument(document, { 0: "DATE", 1: "AMOUNT", 2: "DESCRIPTION" });
    const rows = createTransientImportReviewRows(document, scan.columns, scan.mapping);
    expect(rows.map(({ categoryId }) => getManualCategory(categoryId)?.name)).toEqual([
      "Health / pharmacy", "Needs review", "Public transport", "Needs review",
    ]);
    expect(rows.every((row) => !row.categoryConfirmed && row.reviewState === "UNREVIEWED")).toBe(true);
  });

  it("leaves existing transfer and confirmed-user-rule priority intact", () => {
    expect(classify("Bank transfer to Petbarn")).toMatchObject({ category: "Needs review", source: "FALLBACK", requiresReview: true });
    const userCategory = manualCategories.find(({ name }) => name === "Gifts")!;
    const data = saveConfirmedMerchantRule(emptyLocalMerchantData(), {
      merchantName: "Petbarn",
      categoryId: userCategory.id,
      now: new Date("2026-12-01T00:00:00Z"),
    });
    expect(suggestImportReviewCategory("Petbarn", data, "EFTPOS PETBARN Fictional Arcade", -200)).toMatchObject({
      categoryId: userCategory.id, source: "USER_RULE", requiresReview: true,
    });
  });
});
