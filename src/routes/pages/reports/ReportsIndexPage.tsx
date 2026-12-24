import { Link } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { REPORT_GROUPS, useViewableReports } from '@/features/reports';

/**
 * `/reports` (ADMIN_SITEMAP A-30) — the reports this staff member may open, grouped as in the
 * sitemap. A report needs `reports.view` plus its domain permission (GST: `tax.view`, …).
 */
export function ReportsIndexPage() {
  const reports = useViewableReports();
  const groups = REPORT_GROUPS.map((group) => ({
    group,
    reports: reports.filter((def) => def.group === group),
  })).filter((entry) => entry.reports.length > 0);

  return (
    <>
      <PageHeader title="Reports" />
      <p className="mb-6 max-w-2xl text-sm text-ink-600">
        Figures are worked out live from orders, payments and stock, in India time. Amounts include
        tax unless a column says otherwise.
      </p>
      {groups.length === 0 ? (
        <EmptyState title="No reports for your role">
          Each report also needs the permission of its area, such as tax or payments.
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {groups.map(({ group, reports: list }) => (
            <section key={group} aria-labelledby={`reports-${group}`}>
              <h2 id={`reports-${group}`} className="mb-3 text-xl">
                {group}
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((def) => (
                  <li key={def.key} className="border border-line-200 bg-white p-4">
                    <Link to={`/reports/${def.key}`} className="font-semibold text-wine-700">
                      {def.title}
                    </Link>
                    <p className="mt-1 text-sm text-ink-600">{def.summary}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
