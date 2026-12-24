import { useState } from 'react';
import { Link } from 'react-router';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { isApiError } from '@/lib/apiClient';
import { saveBlob } from '@/lib/download';
import { toProblem, type FormProblem } from '@/lib/forms';

import { exportFilename, exportReport } from '../api';
import type { ReportDef } from '../catalogue';
import { formatCount } from '../format';
import { exportFilters, istToday } from '../query';
import type { DateWindow, ExportFormat, QueuedExport, ReportQuery } from '../types';

const FORMATS: { format: ExportFormat; label: string }[] = [
  { format: 'csv', label: 'CSV' },
  { format: 'xlsx', label: 'Excel' },
  { format: 'pdf', label: 'PDF' },
];

/**
 * A file download does not carry the API's error details, so the one refusal that needs them
 * (too many rows, 422 `EXPORT_TOO_LARGE`) is worded here from the API's limits.
 */
function exportProblem(error: unknown, format: ExportFormat): FormProblem {
  if (isApiError(error) && error.status === 422 && error.message.startsWith('Too many rows')) {
    return {
      message:
        format === 'pdf'
          ? 'Too many rows for a PDF (at most 5,000). Use CSV or Excel, or narrow the filters.'
          : 'Too many rows for one export (at most 1,000,000). Narrow the filters.',
      requestId: null,
    };
  }
  return toProblem(error);
}

/**
 * Print and export. Print uses the browser's own print of what is on screen (the print layout
 * leaves out the menu and the controls). Export asks the API for the whole filtered set; large
 * exports run in the background and get a status page. The customer reports ask for the
 * password again (the API answers 403 `REAUTH_REQUIRED`).
 */
export function ReportActions({
  def,
  query,
  range,
  canExport,
}: {
  def: ReportDef;
  query: ReportQuery;
  range: DateWindow | null;
  canExport: boolean;
}) {
  const withReauth = useReauth();
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [queued, setQueued] = useState<QueuedExport | null>(null);

  const run = async (format: ExportFormat, label: string) => {
    setBusy(format);
    setProblem(null);
    setDone(null);
    setQueued(null);
    try {
      const filename = exportFilename(def.key, range, format, istToday());
      const outcome = await withReauth(() =>
        exportReport(def.key, { format, filters: exportFilters(query) }, filename),
      );
      if (outcome.kind === 'queued') {
        setQueued(outcome.job);
      } else {
        saveBlob(outcome.blob, outcome.filename);
        setDone(`The ${label} file is downloading.`);
      }
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) setProblem(exportProblem(error, format));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mb-4 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => window.print()}>
          Print
        </Button>
        {canExport &&
          FORMATS.map(({ format, label }) => (
            <Button
              key={format}
              variant="secondary"
              size="sm"
              disabled={busy !== null}
              onClick={() => void run(format, label)}
            >
              {busy === format ? 'Exporting…' : `Export ${label}`}
            </Button>
          ))}
      </div>
      {canExport && def.customerData === true && (
        <p className="mt-2 text-xs text-ink-600">
          This report holds customer data: export asks for your password again.
        </p>
      )}
      <FormAlert problem={problem} className="mt-3" />
      {done !== null && (
        <FormAlert tone="success" className="mt-3">
          {done}
        </FormAlert>
      )}
      {queued !== null && (
        <FormAlert tone="info" className="mt-3">
          The export has {formatCount(queued.rowCount)} rows, so it is prepared in the background.{' '}
          <Link to={`/reports/exports/${queued.exportId}`} className="text-wine-700">
            See the export status
          </Link>
        </FormAlert>
      )}
    </div>
  );
}

/**
 * Print layout: only the report (`#report-print`) is printed, without the menu, the top bar and
 * the controls, and wide tables print in full.
 */
export function PrintStyles() {
  return (
    <style href="admin-report-print" precedence="default">
      {`@media print {
  body * { visibility: hidden; }
  #report-print, #report-print * { visibility: visible; }
  #report-print { position: absolute; left: 0; top: 0; width: 100%; }
  #report-print table { page-break-inside: auto; }
  #report-print tr { page-break-inside: avoid; }
}`}
    </style>
  );
}
