import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ isLoaded: true, isSignedIn: true }));
vi.mock("@clerk/nextjs", () => ({
  useUser: () => auth,
  SignInButton: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../components/manual-transactions", () => ({ ManualTransactions: () => null }));
import { activateTransactionDialog, DurableManualTransactions } from "../components/durable-manual-transactions";

function source(path: string) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

describe("calm transaction layout", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    auth.isLoaded = true;
    auth.isSignedIn = true;
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("puts search outside the closed Filters disclosure and offers one Add and one Import", () => {
    const html = renderToStaticMarkup(<DurableManualTransactions />);
    const controls = html.match(/<section[^>]*aria-label="Transaction month and search"[^>]*>([\s\S]*?)<\/section>/u)?.[1];
    expect(controls).toBeDefined();
    const [search, filters] = controls!.split("<details");
    expect(search).toContain('aria-label="Search this month"');
    expect(filters).toContain("Filters");
    expect(filters).toContain("All directions");
    expect(filters).toContain("All categories");
    expect(filters?.split(">")[0]).not.toContain("open");
    expect(html.match(/<button\b[^>]*>(?:(?!<\/button>)[\s\S])*? Add transaction<\/button>/gu)).toHaveLength(1);
    expect(html.match(/href="\/import"/gu)).toHaveLength(1);
  });

  it("keeps the add-arrival draft out of the signed-out fallback", () => {
    auth.isSignedIn = false;
    const html = renderToStaticMarkup(<DurableManualTransactions openCreateOnArrival />);
    expect(html).toContain("Sign in to view account transactions");
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain('aria-label="Search this month"');
  });

  it("only accepts a single add intent and consumes it without saving", () => {
    const route = source("app/transactions/page.tsx");
    const client = source("components/durable-manual-transactions.tsx");
    expect(route).toContain('openCreateOnArrival={resolvedSearchParams?.action === "add"}');
    const effect = client.match(/useEffect\(\(\) => \{\s+if \(!openCreateOnArrival\)([\s\S]*?)\}, \[openCreateOnArrival, openCreate\]\);/u)?.[1];
    expect(effect).toBeDefined();
    expect(effect).toContain('actions.length !== 1 || actions[0] !== "add"');
    expect(effect).toContain('destination.searchParams.delete("action")');
    expect(effect).toContain('window.history.replaceState(null, "", destination)');
    expect(effect).toContain("openCreate()");
    expect(effect).not.toMatch(/fetch|saveEditor|createAccountManualTransaction/u);
  });

  it("uses one actionable blank-state message and clears all constraints on a no-match", () => {
    const client = source("components/durable-manual-transactions.tsx");
    const empty = client.match(/activeTransactions.length === 0 \? \(([\s\S]*?)\) : \(/u)?.[1];
    expect(empty).toContain("No transactions in");
    expect(empty).not.toContain("onClick={openCreate}");
    expect(client).toMatch(/categorySpending\.totalCents > 0/u);
    expect(client).toContain('setSearchQuery(""); setCategoryFilter(null); clearLedgerFilters();');
  });
});

describe("transaction modal focus", () => {
  function fixture(originKind: "opener" | "body" | "removed") {
    const order: string[] = [];
    const page = { body: {}, activeElement: null as unknown };
    const opener = {
      isConnected: originKind !== "removed",
      focus: () => { order.push("opener"); page.activeElement = opener; },
    };
    page.activeElement = originKind === "body" ? page.body : opener;
    const heading = { focus: () => { order.push("heading"); page.activeElement = heading; } };
    const fallback = { focus: () => { order.push("fallback"); page.activeElement = fallback; } };
    const dialog = { ownerDocument: page, showModal: () => order.push("open"), close: () => order.push("close") };
    const cleanup = activateTransactionDialog(dialog as unknown as HTMLDialogElement, heading as unknown as HTMLElement, () => fallback as unknown as HTMLElement);
    expect(page.activeElement).toBe(heading);
    cleanup();
    return order;
  }

  it.each([["opener", "opener"], ["body", "fallback"], ["removed", "fallback"]] as const)("focuses the title and restores focus from %s", (origin, destination) => {
    expect(fixture(origin)).toEqual(["open", "heading", "close", destination]);
  });

  it("uses native modal semantics with a guarded cancel action while saving", () => {
    const component = source("components/durable-manual-transactions.tsx");
    expect(component).toContain("<dialog");
    expect(component).toContain('aria-labelledby="transaction-modal-title"');
    expect(component).toContain('onCancel={(event) => { event.preventDefault(); if (!closeDisabled) onClose(); }}');
    expect(component).toContain('disabled={closeDisabled}');
    expect(component).toContain('closeDisabled={isSaving}');
  });
});
