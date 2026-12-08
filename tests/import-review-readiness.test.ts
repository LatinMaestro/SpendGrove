import { describe, expect, it } from "vitest";
import type { ImportReviewRow } from "@/lib/import-review";
import { countImportReviewRowsNeedingAttention, countReadyImportRows, countRowsInNeedsReviewCategory, createImportReviewWorkingSet, defaultImportReviewWorkingSet, filterImportReviewRows, filterImportReviewRowsByWorkingSet, importReviewBlockerMessage, importReviewRowBlockers, importReviewRowHasHardBlocker, importReviewRowNeedsAttention } from "@/lib/import-review-readiness";
import { getImportReviewPage, importReviewPageCount } from "@/lib/import-review-acceptance";
import { manualCategories } from "@/lib/manual-categories";

const categoryId = (name: string) => manualCategories.find((category) => category.name === name)!.id;
function row(overrides: Partial<ImportReviewRow> = {}): ImportReviewRow {
  return { id: "row-1", rowNumber: 1, date: "2026-06-19", amountCents: -1000, description: "Synthetic merchant", merchantName: "Synthetic merchant", categoryId: categoryId("Groceries"), action: "IMPORT", warningCodes: [], suggestionSource: "FALLBACK", suggestionConfidence: "LOW", suggestionReason: "Review", categoryConfirmed: true, merchantEdited: false, reviewState: "MANUALLY_REVIEWED", ...overrides };
}

describe("import review readiness and filtering", () => {
  it("marks a valid manually selected category ready when no blocker remains", () => {
    const ready = row();
    expect(importReviewRowNeedsAttention(ready)).toBe(false);
    expect(importReviewRowBlockers(ready)).toEqual([]);
    expect(countReadyImportRows([ready])).toBe(1);
  });

  it("treats valid suggested and remembered categories as ready without confirmation", () => {
    const suggested = row({ id: "suggested", categoryConfirmed: false, reviewState: "UNREVIEWED", suggestionSource: "KEYWORD", suggestionConfidence: "MEDIUM", warningCodes: ["NON_CRITICAL_SYNTHETIC_WARNING"] });
    const remembered = row({ id: "remembered", categoryConfirmed: false, reviewState: "UNREVIEWED", suggestionSource: "USER_RULE", suggestionConfidence: "HIGH" });
    expect(importReviewRowNeedsAttention(suggested)).toBe(false);
    expect(importReviewRowNeedsAttention(remembered)).toBe(false);
    expect(countImportReviewRowsNeedingAttention([suggested, remembered])).toBe(0);
    expect(countReadyImportRows([suggested, remembered])).toBe(2);
  });

  it("blocks zero-dollar rows before commit and explains why", () => {
    const zero = row({ amountCents: 0 });
    const blockers = importReviewRowBlockers(zero);
    expect(blockers).toContain("AMOUNT");
    expect(importReviewBlockerMessage(blockers)).toContain("non-zero amount");
  });

  it("treats the approved Needs review category as a soft warning", () => {
    const needsReview = row({ categoryId: categoryId("Needs review"), categoryConfirmed: false });
    expect(importReviewRowHasHardBlocker(needsReview)).toBe(false);
    expect(importReviewRowNeedsAttention(needsReview)).toBe(true);
    expect(countRowsInNeedsReviewCategory([needsReview])).toBe(1);
  });

  it("starts a large prepared import with just flagged rows across the whole file", () => {
    const rows = Array.from({ length: 120 }, (_, i) => row({
      id: `row-${i + 1}`,
      rowNumber: i + 1,
      ...(i === 29 || i === 91 ? { categoryId: categoryId("Needs review"), categoryConfirmed: false } : {}),
      ...(i === 119 ? { amountCents: 0 } : {}),
    }));
    const snapshot = rows.map((candidate) => ({ ...candidate }));
    const workingSet = defaultImportReviewWorkingSet(rows, {});
    expect(workingSet).toEqual(["row-30", "row-92", "row-120"]);
    const focused = filterImportReviewRowsByWorkingSet(rows, workingSet!);
    expect(importReviewPageCount(rows)).toBe(5);
    expect(importReviewPageCount(focused)).toBe(1);
    expect(getImportReviewPage(focused, 1).map((candidate) => candidate.id)).toEqual(workingSet);
    expect(rows).toEqual(snapshot);
    expect(countReadyImportRows(rows)).toBe(117);
  });

  it("does not open to an empty exceptions view when there are no flagged rows", () => {
    expect(defaultImportReviewWorkingSet([row()], {})).toBeNull();
    expect(defaultImportReviewWorkingSet([], {})).toBeNull();
  });

  it("keeps a captured filtered working set stable after category selection", () => {
    const unresolved = row({ id: "unresolved", categoryId: categoryId("Needs review"), categoryConfirmed: false });
    const alreadyReady = row({ id: "ready" });
    const workingSet = createImportReviewWorkingSet([unresolved, alreadyReady]);
    expect(workingSet).toEqual(["unresolved"]);

    const resolved = row({ id: "unresolved", categoryId: categoryId("Groceries"), categoryConfirmed: true });
    const visible = filterImportReviewRowsByWorkingSet([resolved, alreadyReady], workingSet);
    expect(visible).toEqual([resolved]);
    expect(importReviewRowNeedsAttention(visible[0])).toBe(false);
  });

  it("refreshes the filtered set only when intentionally recaptured", () => {
    const unresolved = row({ id: "unresolved", categoryId: categoryId("Needs review"), categoryConfirmed: false });
    const initial = createImportReviewWorkingSet([unresolved]);
    const resolved = row({ id: "unresolved", categoryId: categoryId("Groceries"), categoryConfirmed: true });
    expect(filterImportReviewRowsByWorkingSet([resolved], initial)).toHaveLength(1);
    expect(filterImportReviewRowsByWorkingSet([resolved], createImportReviewWorkingSet([resolved]))).toHaveLength(0);
  });

  it("retains the dynamic filter helper for non-working-set callers", () => {
    const ready = row({ id: "ready" });
    const unresolved = row({ id: "unresolved", categoryId: categoryId("Needs review"), categoryConfirmed: false });
    expect(filterImportReviewRows([ready, unresolved], true)).toEqual([unresolved]);
    expect(filterImportReviewRows([ready, unresolved], false)).toEqual([ready, unresolved]);
  });

  it("keeps unresolved Merge rows filtered until an eligible target is chosen", () => {
    const merge = row({ id: "merge", action: "MERGE" });
    expect(importReviewRowNeedsAttention(merge)).toBe(true);
    expect(importReviewRowNeedsAttention(merge, { merge: { rowId: "merge", targetTransactionId: "manual-1", selectedAt: "2026-06-19T00:00:00.000Z", status: "REVIEW_ONLY" } })).toBe(false);
  });
});
