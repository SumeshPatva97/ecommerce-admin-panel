import { Link, useParams } from 'react-router';

import { Card, PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  findReport,
  formatCount,
  useExportJob,
  type ExportJob,
  type ExportStatus,
} from '@/features/reports';
import { isNotFound } from '@/lib/apiClient';
import { formatDateTime } from '@/lib/dates';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS: Record<ExportStatus, { label: string; tone: BadgeTone; text: string }> = {
  QUEUED: {
    label: 'Waiting',
    tone: 'muted',
    text: 'The export is waiting its turn. This page checks again every few seconds.',
  },
  PROCESSING: {
    label: 'Preparing',
    tone: 'info',
    text: 'The file is being prepared. This page checks again every few seconds.',
  },
  COMPLETED: { label: 'Ready', tone: 'ok', text: 'The file is ready.' },
  FAILED: {
    label: 'Failed',
    tone: 'danger',
    text: 'The export failed. Run it again, or narrow the filters.',
  },
  EXPIRED: {
    label: 'Expired',
    tone: 'muted',
    text: 'The file is no longer kept. Run the export again.',
  },
};

/** Only an http(s) link from the API is offered for download. */
const safeLink = (url: string | null): string | null => {
  if (url === null) return null;
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
};

/**
 * `/reports/exports/:exportId` — a background export: its status, polled every 5 s while it
 * waits or runs, and the download once the API gives a link. Staff see their own exports only
 * (a Superadmin any); anything else is "not found".
 */
export function ReportExportPage() {
  const { exportId = '' } = useParams();
  const valid = UUID.test(exportId);
  const job = useExportJob(exportId, valid);

  return (
    <>
      <PageHeader title="Report export" back={{ to: '/reports', label: 'Reports' }} />
      {!valid || (job.isError && isNotFound(job.error)) ? (
        <div className="max-w-xl">
          <h2 className="text-2xl">Export not found</h2>
          <p className="mt-2 text-sm text-ink-600">
            You can see only exports you started yourself.
          </p>
        </div>
      ) : job.isPending ? (
        <Skeleton className="h-40" />
      ) : job.isError ? (
        <ErrorState error={job.error} onRetry={() => void job.refetch()} />
      ) : (
        <ExportCard job={job.data} checking={job.isFetching} onCheck={() => void job.refetch()} />
      )}
    </>
  );
}

function ExportCard({
  job,
  checking,
  onCheck,
}: {
  job: ExportJob;
  checking: boolean;
  onCheck: () => void;
}) {
  const running = job.status === 'QUEUED' || job.status === 'PROCESSING';
  const status = STATUS[job.status];
  const def = findReport(job.reportKey);
  const link = job.status === 'COMPLETED' ? safeLink(job.downloadUrl) : null;
  return (
    <Card title={def?.title ?? job.reportKey} className="max-w-2xl">
      <p className="mb-4 flex flex-wrap items-center gap-3 text-sm" aria-live="polite">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span>{status.text}</span>
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-ink-600">Format</dt>
        <dd>{job.format === 'xlsx' ? 'Excel' : job.format.toUpperCase()}</dd>
        <dt className="text-ink-600">Rows</dt>
        <dd>{job.rowCount === null ? '—' : formatCount(job.rowCount)}</dd>
        <dt className="text-ink-600">Requested</dt>
        <dd>{formatDateTime(job.createdAt)}</dd>
        <dt className="text-ink-600">Last change</dt>
        <dd>{formatDateTime(job.updatedAt)}</dd>
        {job.expiresAt !== null && (
          <>
            <dt className="text-ink-600">Kept until</dt>
            <dd>{formatDateTime(job.expiresAt)}</dd>
          </>
        )}
      </dl>
      <div className="mt-5 flex flex-wrap gap-3">
        {running && (
          <Button size="sm" disabled={checking} onClick={onCheck}>
            {checking ? 'Checking…' : 'Check now'}
          </Button>
        )}
        {link !== null && (
          <a href={link} rel="noopener noreferrer" className={buttonClasses({ size: 'sm' })}>
            Download file
          </a>
        )}
        {def !== undefined && (
          <Link
            to={`/reports/${def.key}`}
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            Back to the report
          </Link>
        )}
      </div>
      {job.status === 'COMPLETED' && link === null && (
        <p className="mt-4 text-sm text-ink-600">
          The server has not given a download link for this file yet.
        </p>
      )}
    </Card>
  );
}
