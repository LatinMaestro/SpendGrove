import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/ui/app-primitives";

type ReportDestination = Readonly<{
  title: string;
  description?: string;
  href: string;
}>;

function ReportGroup({
  headingId,
  title,
  description,
  reports,
}: Readonly<{
  headingId: string;
  title: string;
  description?: string;
  reports: readonly ReportDestination[];
}>) {
  return (
    <section aria-labelledby={headingId}>
      <div className="mb-2">
        <h2 id={headingId} className="text-base font-semibold text-foreground">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
      </div>
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface-base">
        {reports.map((report) => (
          <li key={report.href} className="first:[&>a]:rounded-t-xl last:[&>a]:rounded-b-xl">
            <Link
              href={report.href}
              className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
            >
              <span className="min-w-0">
                {report.title}
                {report.description ? (
                  <span className="mt-0.5 block text-xs font-normal text-muted">{report.description}</span>
                ) : null}
              </span>
              <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-teal" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const monthlyReports: readonly ReportDestination[] = [
  { title: "Monthly activity", description: "Income, spending and category totals.", href: "/transactions" },
  { title: "Budget performance", href: "/budgets" },
  { title: "Regular payments", href: "/regular-payments" },
];

const financialYearReports: readonly ReportDestination[] = [
  { title: "Property records", href: "/reports/properties" },
  { title: "Loan repayment records", href: "/reports/loans" },
  {
    title: "Accountant pack",
    description: "Download existing reports and exports.",
    href: "/reports/accountant-pack",
  },
];

const otherRecords: readonly ReportDestination[] = [
  {
    title: "Import history",
    description: "Review import totals without viewing the source CSV.",
    href: "/import",
  },
  {
    title: "Full account export",
    description: "Find your JSON download in data and privacy settings.",
    href: "/settings#data-and-privacy-heading",
  },
];

export default function ReportsPage() {
  return (
    <AppShell>
      <PageHeader title="Reports" />
      <div className="max-w-2xl space-y-6">
        <ReportGroup headingId="monthly-reports-heading" title="Monthly" reports={monthlyReports} />
        <ReportGroup
          headingId="financial-year-reports-heading"
          title="Financial year"
          description="1 July to 30 June. For record-keeping, not tax advice."
          reports={financialYearReports}
        />
        <ReportGroup headingId="other-records-heading" title="Other records" reports={otherRecords} />
      </div>
    </AppShell>
  );
}
