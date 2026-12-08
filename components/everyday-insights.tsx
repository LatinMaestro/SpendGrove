"use client";

import { SignInButton, useUser } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useUserSettings } from "@/components/settings-provider";
import { LoadingState, ProgressRow } from "@/components/ui/app-primitives";
import { formatAudFromCents } from "@/lib/money";

type InsightSnapshot = {
  currentMonth: { label: string; spendCents: number };
  trend: { direction: "UP" | "DOWN" | "SAME" | "NO_PREVIOUS"; differenceCents: number };
  recentTransactions: Array<{ id: string; date: string; description: string; amountCents: number }>;
  categories: Array<{
    id: string | null;
    label: string;
    spendCents: number;
    differenceCents: number;
    direction: "UP" | "DOWN" | "SAME" | "NEW";
  }>;
  budgets: Array<{ id: string; categoryLabel: string; amountCents: number; spentCents: number; remainingCents: number }>;
  recurring: Array<{ id: string; label: string; expectedAmountCents: number | null }>;
};

type InsightResult = { ok: true; insights: InsightSnapshot } | { ok: false; error: string };

const primary = "inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-evergreen px-4 text-sm font-bold text-white hover:bg-brand-teal focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2";
const quiet = "inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-brand-evergreen underline decoration-brand-evergreen/40 underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2";
const recentDate = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function loadInsights(signal: AbortSignal): Promise<InsightResult> {
  try {
    const response = await fetch("/api/account/insights?view=home", { cache: "no-store", signal });
    const payload = await response.json() as InsightResult;
    if (response.ok && payload.ok && Array.isArray(payload.insights.recentTransactions)) return payload;
  } catch {
    // An unavailable response must not be mistaken for an empty account.
  }
  return { ok: false, error: "Your monthly overview couldn’t be loaded. Try again." };
}

function comparisonCopy(direction: "UP" | "DOWN" | "SAME" | "NO_PREVIOUS" | "NEW", cents: number) {
  if (direction === "NO_PREVIOUS") return null;
  if (direction === "NEW") return "New this month";
  if (direction === "SAME") return "About the same as last month";
  return formatAudFromCents(Math.abs(cents)) + (direction === "UP" ? " more than last month" : " less than last month");
}

export function HomeMonthlyOverview({ snapshot, showSetup = false }: Readonly<{ snapshot: InsightSnapshot; showSetup?: boolean }>) {
  const hasActivity = snapshot.recentTransactions.length > 0 || snapshot.currentMonth.spendCents > 0;
  const trend = comparisonCopy(snapshot.trend.direction, snapshot.trend.differenceCents);
  const hasDetails = snapshot.budgets.length > 0 || snapshot.recurring.length > 0 || snapshot.categories.length > 0;

  return (
    <div className="space-y-7">
      <section className="rounded-2xl bg-surface-base px-5 py-6 sm:px-7" aria-labelledby="home-month-heading">
        <p className="text-sm font-semibold text-muted">{snapshot.currentMonth.label}</p>
        {hasActivity ? (
          <>
            <h2 id="home-month-heading" className="mt-2 text-base font-semibold text-foreground">Everyday spending</h2>
            <p className="money-value mt-1 break-words text-4xl font-bold tracking-tight text-brand-evergreen sm:text-5xl">
              {formatAudFromCents(snapshot.currentMonth.spendCents)}
            </p>
            {trend && <p className="mt-2 text-sm text-muted">{trend}</p>}
            <Link href="/transactions?action=add" className={"mt-5 " + primary}>Add transaction</Link>
          </>
        ) : (
          <>
            <h2 id="home-month-heading" className="mt-2 text-2xl font-bold tracking-tight text-foreground">No transactions yet</h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-muted">Import a bank CSV to see where your money went, or add your first transaction manually.</p>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link href="/import" className={primary}>Import CSV</Link>
              <Link href="/transactions?action=add" className={quiet}>Add manually</Link>
            </div>
          </>
        )}
      </section>

      {snapshot.recentTransactions.length > 0 && (
        <section className="px-1 sm:px-2" aria-labelledby="home-recent-heading">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h2 id="home-recent-heading" className="text-lg font-bold text-foreground">Recent transactions</h2>
            <Link href="/transactions" className={quiet}>View transactions</Link>
          </div>
          <ul className="mt-1 divide-y divide-border border-y border-border">
            {snapshot.recentTransactions.slice(0, 3).map((transaction) => (
              <li key={transaction.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{transaction.description}</p>
                  <time dateTime={transaction.date} className="mt-0.5 block text-xs text-muted">{recentDate.format(new Date(transaction.date))}</time>
                </div>
                <span className="money-value text-right text-sm font-semibold text-foreground">{formatAudFromCents(transaction.amountCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasDetails && (
        <details className="border-b border-border px-1 pb-2 sm:px-2">
          <summary className="min-h-11 cursor-pointer rounded-lg py-3 text-sm font-semibold text-brand-evergreen focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">More about this month</summary>
          <div className="space-y-5 pb-3 pt-2">
            {snapshot.budgets.length > 0 && (
              <section aria-labelledby="home-budgets-heading">
                <h3 id="home-budgets-heading" className="font-semibold text-foreground">Budgets</h3>
                <ul className="divide-y divide-border">
                  {snapshot.budgets.slice(0, 3).map((budget) => (
                    <li key={budget.id} className="py-3">
                      <ProgressRow label={budget.categoryLabel} value={budget.spentCents} max={budget.amountCents} supportingText={formatAudFromCents(budget.remainingCents) + " left"} />
                    </li>
                  ))}
                </ul>
                <Link href="/budgets" className={quiet}>View budgets</Link>
              </section>
            )}
            {snapshot.recurring.length > 0 && (
              <section aria-labelledby="home-regular-heading">
                <h3 id="home-regular-heading" className="font-semibold text-foreground">Regular payments</h3>
                <ul className="divide-y divide-border">
                  {snapshot.recurring.slice(0, 3).map((item) => (
                    <li key={item.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm text-foreground">
                      <span className="min-w-0 break-words">{item.label}</span>
                      {item.expectedAmountCents !== null && <span className="money-value font-semibold">{formatAudFromCents(Math.abs(item.expectedAmountCents))}</span>}
                    </li>
                  ))}
                </ul>
                <Link href="/regular-payments" className={quiet}>View regular payments</Link>
              </section>
            )}
            {snapshot.categories.length > 0 && (
              <section aria-labelledby="home-category-heading">
                <h3 id="home-category-heading" className="font-semibold text-foreground">Category comparisons</h3>
                <ul className="divide-y divide-border">
                  {snapshot.categories.slice(0, 5).map((category) => (
                    <li key={category.id ?? "uncategorised"} className="flex flex-wrap justify-between gap-2 py-3 text-sm text-foreground">
                      <div className="min-w-0 break-words">
                        <p>{category.label}</p>
                        <p className="text-xs text-muted">{comparisonCopy(category.direction, category.differenceCents)}</p>
                      </div>
                      <span className="money-value font-semibold">{formatAudFromCents(category.spendCents)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </details>
      )}

      {showSetup && (
        <aside aria-label="SpendGrove setup" className="px-1 sm:px-2">
          <Link href="/onboarding" className={quiet}>Finish setting up SpendGrove</Link>
        </aside>
      )}
    </div>
  );
}

function InsightExperience({ accountId, showSetup }: Readonly<{ accountId: string | undefined; showSetup: boolean }>) {
  const [result, setResult] = useState<InsightResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void loadInsights(controller.signal).then((next) => {
      if (!controller.signal.aborted) setResult(next);
    });
    return () => controller.abort();
  }, [accountId, attempt]);

  if (!result) return <LoadingState label="Loading this month" />;
  if (result.ok) return <HomeMonthlyOverview snapshot={result.insights} showSetup={showSetup} />;

  return (
    <div className="rounded-xl border border-border bg-surface-base px-4 py-3">
      <p role="alert" className="text-sm text-foreground">{result.error}</p>
      <button type="button" className={quiet} onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>Try again</button>
    </div>
  );
}

export function EverydayInsights({ accountPersistenceAvailable }: Readonly<{ accountPersistenceAvailable: boolean }>) {
  const { isLoaded, isSignedIn, user } = useUser();
  const { isReady, settings } = useUserSettings();

  if (!accountPersistenceAvailable) {
    return <p role="status" className="text-sm text-muted">Account records are unavailable right now.</p>;
  }
  if (!isLoaded) return <LoadingState label="Checking your account" />;
  if (!isSignedIn) {
    return (
      <section className="rounded-2xl bg-surface-base p-5" aria-labelledby="home-sign-in-heading">
        <h2 id="home-sign-in-heading" className="font-semibold text-foreground">See your monthly overview</h2>
        <p className="mt-1 text-sm text-muted">Sign in to view your spending and recent transactions.</p>
        <SignInButton mode="modal"><button type="button" className={"mt-4 " + primary}>Sign in</button></SignInButton>
      </section>
    );
  }
  return <InsightExperience
    key={user?.id}
    accountId={user?.id}
    showSetup={isReady && !settings.onboardingComplete}
  />;
}
