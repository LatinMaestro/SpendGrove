import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const review = readFileSync(new URL("../components/import-review-foundation.tsx", import.meta.url), "utf8");
const catalogue = readFileSync(new URL("../components/custom-category-controls.tsx", import.meta.url), "utf8");

describe("import review account isolation", () => {
  it("keys review state to the account ID rather than just the signed-in flag", () => {
    expect(review).toContain('isLoaded && isSignedIn ? user?.id : undefined');
    expect(review).toContain('`owner:${reviewOwnerId}`');
    expect(review).toContain('<ScopedImportReview key={reviewScope}');
    expect(review).toContain("const reviewOwnerId = ownerId ?? lastOwnerId;");
    expect(review).toContain("if (!isSignedIn) return (");
    expect(review).toContain("Sign back into the same account to continue this review.");
  });

  it("gates account reads and resets the runtime category cache for the next review", () => {
    expect(review).toContain("useMemo(() => ({ current: false, active: isSignedIn }), [isSignedIn])");
    expect(review).toContain("useCustomCategoryCatalogue({ accountActive: isSignedIn, lifetime: currentReview })");
    expect(review).toMatch(/listAccountTransactionsForImportReview\(\).then\(\(result\) => \{\s+if \(cancelled \|\| !currentReview.current\) return/);
    expect(review).toMatch(/\.then\(\(properties\) => \{\s+if \(cancelled \|\| !currentReview.current\) return/);
    expect(review).toMatch(/currentReview.current = false;\s+setRuntimeCustomCategories\(\[\]\)/);
    expect(catalogue).toMatch(/if \(!accountActive\) return;[\s\S]*?listAccountCustomCategories\(\)/);
  });

  it("drops late category changes even after leaving the unscoped Settings screen", () => {
    expect(catalogue).toContain("return mounted.current && accountActive && (lifetime?.current ?? true);");
    expect(catalogue).toMatch(/return \(\) => \{ mounted.current = false; \};/);
    expect(catalogue.match(/\.then\(\(result\) => \{\s+if \(!accountCurrent\(\)\) return;/g)).toHaveLength(3);
  });
});
