import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { EverydayInsights } from "@/components/everyday-insights";
import { PageHeader } from "@/components/ui/app-primitives";
import { getBuildSafeClerkEnvStatus, getBuildSafeDatabaseEnvStatus } from "@/src/server/env";

export default function HomePage() {
  const clerkStatus = getBuildSafeClerkEnvStatus();
  const databaseStatus = getBuildSafeDatabaseEnvStatus();
  const accountPersistenceAvailable = clerkStatus.clerkConfigured && databaseStatus.runtimeDatabaseConfigured;

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Home" />
        <EverydayInsights accountPersistenceAvailable={accountPersistenceAvailable} />
        <div className="mt-6 px-1 sm:px-2">
          <Link
            href="/reports"
            className="inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-brand-evergreen underline decoration-brand-evergreen/40 underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          >
            View reports
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
