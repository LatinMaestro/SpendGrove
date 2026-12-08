import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const source = (name: string) => readFile(new URL(`../components/${name}.tsx`, import.meta.url), "utf8");

describe("import automatic category view", () => {
  it("counts only eligible rows and opens automatic categories in one action", async () => {
    const form = await source("import-review-foundation");
    expect(form).toContain("rows.filter(isAutoAppliedImportCategory)");
    expect(form).toContain("{autoCategoryRows.length} categorised automatically");
    expect(form).toContain('reviewingAutoCategories ? "Back to previous view" : "Review automatic categories"');
    expect(form).toContain("onClick={toggleAutoCategoryReview}");
  });

  it("holds row IDs after switching views and always sends the whole batch to final review", async () => {
    const form = await source("import-review-foundation");
    expect(form).toContain("autoCategoryRows.map((row) => row.id)");
    expect(form).toContain("autoCategoryWorkingSet ?? displayedWorkingSet");
    expect(form).toContain("setReviewPage(pageBeforeAutoReview.current)");
    expect(form).toContain("<ImportCommitPanel rows={rows} mergeSelections={mergeSelections} scan={scan} />");
    expect(form).not.toContain("<ImportCommitPanel rows={filteredRows}");
  });

  it("clears into Needs review without invoking category learning or changing import decisions", async () => {
    const form = await source("import-review-foundation");
    const clear = form.slice(form.indexOf("  function clearAutoCategories()"), form.indexOf("  function refreshNeedsReviewFilter()"));
    expect(clear).toContain("clearAutomaticallyAppliedCategories(rows)");
    expect(clear).toContain("createImportReviewWorkingSet(nextRows, mergeSelections)");
    expect(clear).toContain("reviewSummaryRef.current?.focus()");
    expect(clear).not.toMatch(/updateAction\(|saveRule\(|persistMerchantData\(/);
  });
});
