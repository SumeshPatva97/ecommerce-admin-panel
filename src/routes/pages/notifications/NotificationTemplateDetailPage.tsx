import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  channelLabel,
  ContentCard,
  TemplateFactsCard,
  TemplateForm,
  TemplateStatusBadge,
  useTemplate,
  VariablesCard,
  VariantsCard,
  type Notice,
} from '@/features/notifications';
import { usePermission } from '@/lib/permissions';

import { NotFoundPage } from '../ErrorPages';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/notifications/templates/:templateId` — view, safe preview and (with permission) edit. */
export function NotificationTemplateDetailPage() {
  const { templateId = '' } = useParams();
  if (!UUID.test(templateId)) return <NotFoundPage />;
  return <TemplateDetail templateId={templateId} />;
}

function TemplateDetail({ templateId }: { templateId: string }) {
  const location = useLocation();
  const listSearch = (location.state as { listSearch?: string } | null)?.listSearch ?? '';
  const canUpdate = usePermission('notifications.update');
  const canSeeAudit = usePermission('audit_logs.view');
  const template = useTemplate(templateId);
  const [notice, setNotice] = useState<Notice>(null);

  if (template.isPending) return <Skeleton className="h-96" />;
  if (template.isError) {
    return <ErrorState error={template.error} onRetry={() => void template.refetch()} />;
  }
  const t = template.data;
  if (t === null) return <NotFoundPage />;

  return (
    <>
      <PageHeader
        title={t.name}
        back={{
          to:
            listSearch === ''
              ? '/notifications/templates'
              : `/notifications/templates?${listSearch}`,
          label: 'Templates',
        }}
        status={
          <>
            <TemplateStatusBadge status={t.status} />
            <Badge tone="info">{channelLabel(t.channel)}</Badge>
          </>
        }
      >
        {canSeeAudit && (
          <p className="mt-2 text-sm">
            <Link to={`/audit-logs?entityType=NotificationTemplate&entityId=${t.id}`}>
              Activity
            </Link>
          </p>
        )}
      </PageHeader>
      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-6">
          {notice.text}
        </FormAlert>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {canUpdate ? <TemplateForm key={t.updatedAt} template={t} onNotice={setNotice} /> : null}
          <ContentCard template={t} />
          <VariantsCard template={t} />
        </div>
        <div className="space-y-6">
          <TemplateFactsCard template={t} />
          <VariablesCard template={t} />
        </div>
      </div>
    </>
  );
}
