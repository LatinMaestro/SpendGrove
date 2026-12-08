import { getManualCategory, manualCategories, type ManualCategoryType } from "@/lib/manual-categories";
import { deriveTransactionType, directionCompatibleFallbackCategoryName } from "@/lib/transaction-direction";
import { suggestGroupedMerchantCategory } from "@/lib/import-review-merchant-identity";
import { suggestMerchantCategory, type LocalMerchantData, type MerchantCategorySuggestion, type MerchantSuggestionConfidence } from "@/lib/merchant-rules";
import { sanitizeBankDescription, sanitizeTransactionNarration } from "@/lib/validation/privacy";

type DeterministicSuggestion = {
  pattern: RegExp;
  categoryName: string;
  confidence: MerchantSuggestionConfidence;
  reason: string;
};

const deterministicSuggestions: DeterministicSuggestion[] = [
  {
    pattern: /\b(?:pizza|sushi|red[\s-]*rooster|kfc|mcdonald(?:'|’)?s|hungry[\s-]*jack(?:'|’)?s|domino(?:'|’)?s|uber[\s-]*eats|door[\s-]*dash|menulog)\b/i,
    categoryName: "Coffee / takeaway",
    confidence: "HIGH",
    reason: "Suggested from a clear local takeaway or food-delivery match. Please review before using it.",
  },
  { pattern: /\bbunnings\b/i, categoryName: "Home maintenance", confidence: "MEDIUM", reason: "Suggested from a common home-maintenance merchant. Please review the category." },
  { pattern: /\buber\b/i, categoryName: "Rideshare / taxi", confidence: "MEDIUM", reason: "Suggested from a clear rideshare merchant. Please review before using it." },
  { pattern: /\bcredit[\s-]*card[\s-]*payment\b/i, categoryName: "Credit card payment", confidence: "MEDIUM", reason: "Possible credit card account movement. Review the transfer category before using it." },
  { pattern: /\bato[\s-]*refund\b/i, categoryName: "ATO refund", confidence: "HIGH", reason: "Suggested from a clear ATO refund description. Please review before using it." },
  { pattern: /\btax[\s-]*agent[\s-]*fees?\b/i, categoryName: "Tax agent fees", confidence: "MEDIUM", reason: "Suggested from clear tax-agent wording. Please review before using it." },
  { pattern: /\bprofessional[\s-]*memberships?\b/i, categoryName: "Professional memberships", confidence: "MEDIUM", reason: "Suggested from clear professional-membership wording. Please review before using it." },
  { pattern: /\bdonations?\b/i, categoryName: "Donations", confidence: "MEDIUM", reason: "Suggested from clear donation wording. Please review before using it." },
  { pattern: /\bwork[\s-]*travel\b/i, categoryName: "Work travel", confidence: "MEDIUM", reason: "Suggested from clear work-travel wording. Please review before using it." },
  { pattern: /\bhome[\s-]*office\b/i, categoryName: "Home office", confidence: "MEDIUM", reason: "Suggested from clear home-office wording. Please review before using it." },
  { pattern: /\b(?:training|education[\s-]*course)\b/i, categoryName: "Training / education", confidence: "MEDIUM", reason: "Suggested from clear training or education wording. Please review before using it." },
  { pattern: /\b(?:uniform|protective[\s-]*clothing)\b/i, categoryName: "Uniforms / protective clothing", confidence: "MEDIUM", reason: "Suggested from clear uniform or protective-clothing wording. Please review before using it." },
  { pattern: /\b(?:tools?|equipment)\b/i, categoryName: "Tools / equipment", confidence: "MEDIUM", reason: "Suggested from clear tools or equipment wording. Please review before using it." },
];

type StarterMerchant = { pattern: RegExp; name: string; category: string };

// Small, original list of distinctive storefront names. Avoid guessing what
// someone bought at mixed retailers or from a processor-only descriptor.
const australianStarterMerchants: StarterMerchant[] = [
  { pattern: /^chemist[\s-]*warehouse\b/i, name: "Chemist Warehouse", category: "Health / pharmacy" },
  { pattern: /^priceline[\s-]+pharmacy\b/i, name: "Priceline Pharmacy", category: "Health / pharmacy" },
  { pattern: /^terry[\s-]*white[\s-]*chemmart\b/i, name: "TerryWhite Chemmart", category: "Health / pharmacy" },
  { pattern: /^harris[\s-]+farm[\s-]+markets\b/i, name: "Harris Farm Markets", category: "Groceries" },
  { pattern: /^foodworks\b/i, name: "FoodWorks", category: "Groceries" },
  { pattern: /^petbarn\b/i, name: "Petbarn", category: "Pets" },
  { pattern: /^petstock\b/i, name: "Petstock", category: "Pets" },
  { pattern: /^myki[\s-]+top[\s-]*up\b/i, name: "myki", category: "Public transport" },
  { pattern: /^opal[\s-]+top[\s-]*up\b/i, name: "Opal", category: "Public transport" },
  { pattern: /^kayo[\s-]+sports\b/i, name: "Kayo Sports", category: "Streaming / subscriptions" },
];

const cardNarrationPrefix = /^(?:(?:visa|mastercard|debit|credit)\s+)?(?:eftpos|pos|card\s+purchase|direct\s+debit)\b[\s:#*-]*/i;
const starterMatchExcluded = /\b(?:paypal|stripe|square|afterpay|klarna|zip[\s-]*pay|apple[\s-]*pay|google[\s-]*pay|pay[\s-]*id|bpay|payroll|salary|wages|reimbursement|refund|reversal|chargeback|gift[\s-]*card)\b|\bsq\s*\*/i;

function suggestAustralianStarterMerchant(safeDescription: string, amountCents?: number | null): MerchantCategorySuggestion | null {
  if (typeof amountCents !== "number" || !Number.isFinite(amountCents) || amountCents >= 0) return null;
  if (starterMatchExcluded.test(safeDescription)) return null;
  const merchantDescription = safeDescription.replace(cardNarrationPrefix, "");
  const match = australianStarterMerchants.find(({ pattern }) => pattern.test(merchantDescription));
  if (!match) return null;
  return {
    merchantName: match.name,
    categoryId: categoryIdByName(match.category, "EXPENSE"),
    source: "KEYWORD",
    confidence: "MEDIUM",
    reason: "Suggested from a known Australian merchant. Check the category before using it.",
    requiresReview: true,
  };
}

const transferContextSuggestions: DeterministicSuggestion[] = [
  { pattern: /\bloan[\s-]*repayment\b/i, categoryName: "Loan repayment", confidence: "HIGH", reason: "Suggested from clear loan-repayment wording. Please review before using it." },
  { pattern: /\brent\b/i, categoryName: "Rent", confidence: "HIGH", reason: "Suggested from a clear user-entered rent purpose. Please review before using it." },
  { pattern: /\bgifts?\b/i, categoryName: "Gifts", confidence: "HIGH", reason: "Suggested from a clear user-entered gift purpose. Please review before using it." },
  { pattern: /\b(?:pizza|sushi|red[\s-]*rooster|kfc|mcdonald(?:'|’)?s|hungry[\s-]*jack(?:'|’)?s|domino(?:'|’)?s|uber[\s-]*eats|door[\s-]*dash|menulog)\b/i, categoryName: "Coffee / takeaway", confidence: "HIGH", reason: "Suggested from a clear user-entered takeaway purpose. Please review before using it." },
  { pattern: /\b(?:translink|public[\s-]*transport|go[\s-]*card)\b/i, categoryName: "Public transport", confidence: "HIGH", reason: "Suggested from clear public-transport wording. Please review before using it." },
  { pattern: /\belectricity\b/i, categoryName: "Electricity", confidence: "HIGH", reason: "Suggested from a clear user-entered electricity purpose. Please review before using it." },
  { pattern: /\b(?:internet|broadband)\b/i, categoryName: "Internet", confidence: "HIGH", reason: "Suggested from a clear user-entered internet purpose. Please review before using it." },
];

const transferStylePattern = /\b(?:osko|bank[\s-]*transfer|transfer|xfer|pay[\s-]*anyone|account[\s-]*movement|between[\s-]*accounts)\b/i;
const internalTransferPattern = /\b(?:internal[\s-]*transfer|account[\s-]*movement|between[\s-]*accounts|own[\s-]*account|to[\s-]*savings|from[\s-]*savings|savings[\s-]*transfer)\b/i;

function categoryIdByName(name: string, type?: ManualCategoryType) {
  const category = manualCategories.find((candidate) =>
    candidate.name === name && (!type || candidate.type === type));
  if (!category) throw new Error(`Missing seeded category: ${name}`);
  return category.id;
}

function needsReviewSuggestion(
  merchantName: string,
  reason: string,
  amountCents?: number | null,
): MerchantCategorySuggestion {
  const fallbackName = amountCents && amountCents !== 0
    ? directionCompatibleFallbackCategoryName(amountCents)
    : "Needs review";
  const fallbackType = amountCents && amountCents !== 0
    ? deriveTransactionType(amountCents)
    : "EXPENSE";
  return {
    merchantName,
    categoryId: categoryIdByName(fallbackName, fallbackType),
    source: "FALLBACK",
    confidence: "LOW",
    reason,
    requiresReview: true,
  };
}

function directionSafeSuggestion(
  suggestion: MerchantCategorySuggestion,
  amountCents?: number | null,
  reason = "The suggested category does not match the money direction. Choose a category before importing.",
): MerchantCategorySuggestion {
  if (amountCents === null || amountCents === undefined || amountCents === 0) return suggestion;
  const category = getManualCategory(suggestion.categoryId);
  const expectedType = deriveTransactionType(amountCents);
  if (category?.type === expectedType) return suggestion;
  return needsReviewSuggestion(suggestion.merchantName, reason, amountCents);
}

function suggestionFromRule(merchantName: string, rule: DeterministicSuggestion): MerchantCategorySuggestion {
  return {
    merchantName,
    categoryId: categoryIdByName(rule.categoryName),
    source: "KEYWORD",
    confidence: rule.confidence,
    reason: rule.reason,
    requiresReview: true,
  };
}

function suggestTransferCategory(
  merchantValue: string,
  bankDescription?: string,
  amountCents?: number | null,
): MerchantCategorySuggestion | null {
  const safeMerchant = sanitizeTransactionNarration(merchantValue) || "Payment";
  const safeDescription = sanitizeBankDescription(bankDescription || merchantValue);
  const context = `${safeMerchant} ${safeDescription}`.trim();
  if (!transferStylePattern.test(context)) return null;
  const contextual = transferContextSuggestions.find((candidate) => candidate.pattern.test(context));
  if (contextual) {
    return directionSafeSuggestion(suggestionFromRule(safeMerchant, contextual), amountCents);
  }
  if (internalTransferPattern.test(context)) {
    return needsReviewSuggestion(
      safeMerchant,
      "This may be a transfer. Confirm the transfer treatment before importing.",
      amountCents,
    );
  }
  return needsReviewSuggestion(
    safeMerchant,
    "This may be a transfer or a payment to someone else. Confirm what happened before importing.",
    amountCents,
  );
}

export function suggestImportReviewCategory(
  merchantValue: string,
  data: LocalMerchantData,
  bankDescription?: string,
  amountCents?: number | null,
): MerchantCategorySuggestion {
  const localSuggestion = suggestMerchantCategory(merchantValue, data);
  if (localSuggestion.source === "USER_RULE" || localSuggestion.source === "USER_ALIAS") {
    return directionSafeSuggestion(localSuggestion, amountCents);
  }

  const grouped = suggestGroupedMerchantCategory(merchantValue, data);
  if (grouped) return directionSafeSuggestion(grouped, amountCents);

  const transferSuggestion = suggestTransferCategory(merchantValue, bankDescription, amountCents);
  if (transferSuggestion) return transferSuggestion;

  if (localSuggestion.source !== "FALLBACK") {
    return directionSafeSuggestion(localSuggestion, amountCents);
  }

  const safeDescription = sanitizeBankDescription(bankDescription || merchantValue);
  const context = `${localSuggestion.merchantName} ${safeDescription}`.trim();
  const deterministic = deterministicSuggestions.find((candidate) => candidate.pattern.test(context));
  if (!deterministic) {
    return suggestAustralianStarterMerchant(safeDescription, amountCents)
      ?? needsReviewSuggestion(localSuggestion.merchantName, localSuggestion.reason, amountCents);
  }
  return directionSafeSuggestion(
    suggestionFromRule(localSuggestion.merchantName, deterministic),
    amountCents,
  );
}
