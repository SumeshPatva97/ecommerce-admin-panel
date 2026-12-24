import { useQuery, useQueryClient } from '@tanstack/react-query';

import { STALE } from '@/lib/apiClient';

import { listAllTemplates } from './api';
import { notificationKeys } from './keys';
import type { NotificationTemplate } from './types';

/**
 * One template, found in the full list (there is no single-template endpoint). `data` is
 * `undefined` once loaded when the id is unknown.
 */
export function useTemplate(templateId: string) {
  return useQuery({
    queryKey: notificationKeys.allTemplates(),
    queryFn: ({ signal }) => listAllTemplates(signal),
    staleTime: STALE.list,
    select: (all) => all.find((t) => t.id === templateId) ?? null,
  });
}

export function useTemplateCache() {
  const queryClient = useQueryClient();
  return {
    /** Reads every template again, now; the one with `templateId` or null. */
    fetchFresh: async (templateId: string): Promise<NotificationTemplate | null> => {
      const all = await queryClient.fetchQuery({
        queryKey: notificationKeys.allTemplates(),
        queryFn: ({ signal }) => listAllTemplates(signal),
        staleTime: 0,
      });
      return all.find((t) => t.id === templateId) ?? null;
    },
    /** Puts the saved template in place and marks the paged lists as stale. */
    saved: (template: NotificationTemplate) => {
      queryClient.setQueryData<NotificationTemplate[]>(notificationKeys.allTemplates(), (all) =>
        all?.map((t) => (t.id === template.id ? template : t)),
      );
      void queryClient.invalidateQueries({
        queryKey: [...notificationKeys.templates(), 'list'],
      });
    },
  };
}

export function useLogCache() {
  const queryClient = useQueryClient();
  return {
    refresh: () => queryClient.invalidateQueries({ queryKey: notificationKeys.logs() }),
  };
}
