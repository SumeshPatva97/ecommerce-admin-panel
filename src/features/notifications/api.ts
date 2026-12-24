/**
 * `/admin/notifications/*` (ecommerce-api notifications.routes.ts). Neither `notifications.view`
 * nor `notifications.update` is a critical key, so no change asks for re-authentication today and
 * none takes an Idempotency-Key; the screens still run changes through `withReauth`, so a later
 * `REAUTH_REQUIRED` is handled without a code change. A repeated resend within 60 s is answered by
 * the API with the earlier resend (`replayed: true`).
 */
import { api } from '@/lib/apiClient';
import type { PageMeta } from '@/types/api';

import type {
  LogListQuery,
  NotificationLog,
  NotificationTemplate,
  ResendBody,
  ResendResult,
  TemplateListQuery,
  UpdateTemplateBody,
} from './types';
import { LOG_PAGE_SIZE, TEMPLATE_FETCH_ALL_LIMIT, TEMPLATE_PAGE_SIZE } from './types';

export async function listTemplates(query: TemplateListQuery, signal?: AbortSignal) {
  const result = await api.get<NotificationTemplate[], PageMeta>('/admin/notifications/templates', {
    params: { ...query, limit: TEMPLATE_PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

/** Safety stop for the loop below: 20 pages of 100 is far more templates than exist. */
const MAX_TEMPLATE_PAGES = 20;

/**
 * Every template. The API has no `GET /admin/notifications/templates/:templateId`, so the detail
 * page reads them all (one row per event × channel × language: a few dozen) and picks its own.
 */
export async function listAllTemplates(signal?: AbortSignal): Promise<NotificationTemplate[]> {
  const all: NotificationTemplate[] = [];
  for (let page = 1; page <= MAX_TEMPLATE_PAGES; page += 1) {
    const result = await api.get<NotificationTemplate[], PageMeta>(
      '/admin/notifications/templates',
      { params: { page, limit: TEMPLATE_FETCH_ALL_LIMIT }, signal },
    );
    all.push(...result.data);
    if (result.meta?.hasNextPage !== true) break;
  }
  return all;
}

/** Only the changed fields; content changes raise `version`. Unknown placeholders → 422. */
export async function updateTemplate(
  templateId: string,
  body: UpdateTemplateBody,
): Promise<NotificationTemplate> {
  return (
    await api.patch<NotificationTemplate>(`/admin/notifications/templates/${templateId}`, body)
  ).data;
}

export async function listLogs(query: LogListQuery, signal?: AbortSignal) {
  const result = await api.get<NotificationLog[], PageMeta>('/admin/notifications/logs', {
    params: { ...query, limit: LOG_PAGE_SIZE },
    signal,
  });
  return { items: result.data, meta: result.meta };
}

/** Needs a reason (audited). 201 = a new notification, 200 = the resend of the last minute. */
export async function resendNotification(
  notificationId: string,
  body: ResendBody,
): Promise<ResendResult> {
  return (await api.post<ResendResult>(`/admin/notifications/${notificationId}/resend`, body)).data;
}
