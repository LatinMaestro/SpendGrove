import { getReviewCategory, type CustomCategory } from "@/lib/custom-categories";
import { LIKELY_EXISTING_DUPLICATE_WARNING_CODE } from "@/lib/import-duplicate-scoring";
import type { ImportReviewRow } from "@/lib/import-review";
import { canonicalMerchantGroupingKey, isAmbiguousTransferText, isSafeCanonicalMerchantGroupingKey } from "@/lib/import-review-merchant-identity";
import { deriveTransactionType } from "@/lib/transaction-direction";

export type ApplySameMerchantUndo = { sourceRowId: string; affectedRowIds: string[]; previousRows: ImportReviewRow[]; appliedCategoryId: string };
export type ApplySameMerchantResult = { rows: ImportReviewRow[]; affectedCount: number; undo: ApplySameMerchantUndo | null };

const transferLabel = /\b(?:transfer|xfer|pay anyone|osko|internal|(?:own|between) accounts?)\b/i;
const gatewayLabel = /\b(?:pay\s?pal|stripe|square|afterpay|zip(?:money|pay)?|apple\s?pay|google\s?pay|shop\s?pay|klarna|adyen|braintree|tyro|worldpay|zeller|b\s?pay|pay\s?id)\b|(?:^|\s)sq\s*\*/i;

function normaliseExactReviewText(value: string) {
  return value.normalize("NFC").toLocaleLowerCase("en-AU").replace(/\s+/gu, " ").trim();
}

function eligibleMatchKey(row: ImportReviewRow, categories: CustomCategory[]) {
  if (row.action !== "IMPORT" || !row.date || row.amountCents === null
    || row.amountCents === 0 || !Number.isSafeInteger(row.amountCents)
    || row.warningCodes.includes(LIKELY_EXISTING_DUPLICATE_WARNING_CODE)
    || getReviewCategory(categories, row.categoryId)?.type === "TRANSFER") return null;
  // The CSV review row already holds privacy-cleaned strings. Do not run
  // narration normalisation again: it can erase identity or transfer tokens.
  const merchant = normaliseExactReviewText(row.merchantName);
  const narration = normaliseExactReviewText(row.description);
  if (!narration || !isSafeCanonicalMerchantGroupingKey(canonicalMerchantGroupingKey(merchant))
    || isAmbiguousTransferText(merchant, narration)
    || transferLabel.test(merchant) || transferLabel.test(narration)
    || gatewayLabel.test(merchant) || gatewayLabel.test(narration)) return null;
  // Canonical grouping is a safety screen only: don't erase reference,
  // branch or other identity tokens when choosing the target rows.
  return { merchant, narration, direction: deriveTransactionType(row.amountCents) };
}

function matchingEligibleRows(rows: ImportReviewRow[], rowId: string, categories: CustomCategory[]) {
  const source = rows.find((row) => row.id === rowId);
  if (!source?.categoryConfirmed) return null;
  const sourceKey = eligibleMatchKey(source, categories);
  const category = getReviewCategory(categories, source.categoryId);
  if (!sourceKey || !category || category.type !== sourceKey.direction || category.group === "Review"
    || ("isArchived" in category && category.isArchived)) return null;

  const matches = rows.filter((target) => {
    if (target.id === source.id || target.categoryConfirmed || target.merchantEdited || target.reviewState !== "UNREVIEWED") return false;
    const key = eligibleMatchKey(target, categories);
    return key?.merchant === sourceKey.merchant
      && key.narration === sourceKey.narration
      && key.direction === sourceKey.direction;
  });
  return { source, matches };
}

export function countApplySameMerchantMatches(rows: ImportReviewRow[], rowId: string, categories: CustomCategory[] = []) {
  return matchingEligibleRows(rows, rowId, categories)?.matches.length ?? 0;
}

export function applyCategoryToMatchingMerchants(
  rows: ImportReviewRow[],
  rowId: string,
  categories: CustomCategory[] = [],
  expectedCount?: number,
): ApplySameMerchantResult {
  const group = matchingEligibleRows(rows, rowId, categories);
  if (!group || group.matches.length === 0 || (expectedCount !== undefined && group.matches.length !== expectedCount)) return { rows, affectedCount: 0, undo: null };
  const { source, matches } = group;
  const affectedIds = new Set(matches.map((row) => row.id));
  const previousRows = matches.map((row) => ({ ...row }));
  const nextRows = rows.map((row) => affectedIds.has(row.id)
    ? { ...row, categoryId: source.categoryId, categoryConfirmed: true, reviewState: "APPLIED_TO_MATCH" as const, suggestionReason: "Applied to the same merchant in this import." }
    : row);
  return { rows: nextRows, affectedCount: matches.length, undo: { sourceRowId: source.id, affectedRowIds: matches.map((row) => row.id), previousRows, appliedCategoryId: source.categoryId } };
}

export function undoLastApplySameMerchant(rows: ImportReviewRow[], undo: ApplySameMerchantUndo | null) {
  if (!undo) return rows;
  const previousById = new Map(undo.previousRows.map((row) => [row.id, row]));
  return rows.map((row) => {
    const previous = previousById.get(row.id);
    if (!previous || row.reviewState !== "APPLIED_TO_MATCH" || row.categoryId !== undo.appliedCategoryId) return row;
    return { ...row, categoryId: previous.categoryId, categoryConfirmed: previous.categoryConfirmed, reviewState: previous.reviewState, suggestionReason: previous.suggestionReason };
  });
}
