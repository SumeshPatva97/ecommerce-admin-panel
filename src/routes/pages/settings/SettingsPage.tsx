import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  groupLabel,
  listSettings,
  orderSections,
  SettingsSectionForm,
  settingsKeys,
  TAX_GROUP,
  type Setting,
  type SettingGroup,
} from '@/features/settings';
import { LargerScreenNotice } from '@/features/staff';
import { cn } from '@/lib/cn';
import { usePermission } from '@/lib/permissions';

/** Puts the saved rows (new value and version) into the cached list. */
function mergeUpdated(groups: SettingGroup[], updated: Setting[]): SettingGroup[] {
  const byKey = new Map(updated.map((s) => [s.key, s]));
  return groups.map((group) => ({
    ...group,
    settings: group.settings.map((s) => byKey.get(s.key) ?? s),
  }));
}

/**
 * `/settings?section=` — system settings (ADMIN_SITEMAP.md A-34). Sections are the API's groups;
 * each saves on its own after the password check. GST settings live under GST & tax.
 */
export function SettingsPage() {
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const canUpdate = usePermission('settings.update');
  const canTax = usePermission('tax.view');
  const [notice, setNotice] = useState<{ section: string; text: string } | null>(null);
  const settings = useQuery({
    queryKey: settingsKeys.list(),
    queryFn: ({ signal }) => listSettings(signal),
  });

  const sections = orderSections((settings.data ?? []).filter((g) => g.group !== TAX_GROUP));
  const wanted = params.get('section');
  const current = sections.find((g) => g.group === wanted) ?? sections[0];

  return (
    <>
      <PageHeader title="Settings" />
      <LargerScreenNotice />
      {settings.isPending ? (
        <Skeleton className="h-96" />
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      ) : current === undefined ? (
        <EmptyState title="No settings yet" />
      ) : (
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <nav aria-label="Settings sections" className="lg:w-56 lg:shrink-0">
            <ul className="flex flex-wrap gap-1 lg:flex-col">
              {sections.map((section) => {
                const active = section.group === current.group;
                return (
                  <li key={section.group}>
                    <Link
                      to={`/settings?section=${section.group}`}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex min-h-11 items-center rounded-sm px-3 text-sm no-underline',
                        active
                          ? 'bg-wine-50 font-semibold text-wine-800'
                          : 'text-ink-600 hover:text-ink-900',
                      )}
                    >
                      {groupLabel(section.group)}
                    </Link>
                  </li>
                );
              })}
            </ul>
            {canTax && (
              <p className="mt-4 px-3 text-sm text-ink-600">
                GSTIN, state and invoice settings are in{' '}
                <Link to="/tax/settings" className="text-wine-700">
                  GST &amp; tax
                </Link>
                .
              </p>
            )}
          </nav>
          <div className="min-w-0 flex-1 space-y-4">
            {!canUpdate && (
              <FormAlert tone="info">You can see settings but not change them.</FormAlert>
            )}
            {notice !== null && notice.section === current.group && (
              <FormAlert tone="success">{notice.text}</FormAlert>
            )}
            <SettingsSectionForm
              // A new version (after a save or a reload) starts the form from the stored values.
              key={`${current.group}:${current.settings.map((s) => s.version).join(',')}`}
              section={current}
              canUpdate={canUpdate}
              onReload={async () => {
                setNotice(null);
                await settings.refetch();
              }}
              onSaved={(updated) => {
                queryClient.setQueryData<SettingGroup[]>(settingsKeys.list(), (old) =>
                  old === undefined ? old : mergeUpdated(old, updated),
                );
                setNotice({
                  section: current.group,
                  text:
                    updated.length === 1 ? 'Setting saved.' : `${updated.length} settings saved.`,
                });
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
