/**
 * `/admin/settings` (ecommerce-api settings.routes.ts). `PATCH` needs `settings.update` and is a
 * critical operation (403 `REAUTH_REQUIRED` → wrap in `withReauth`); `tax.*` keys also need
 * `tax.update` and are edited on GST & tax instead.
 */
import { api } from '@/lib/apiClient';

import type { Setting, SettingChange, SettingGroup } from './types';

export async function listSettings(signal?: AbortSignal): Promise<SettingGroup[]> {
  return (await api.get<SettingGroup[]>('/admin/settings', { signal })).data;
}

/** Saves the changed keys; each carries the `version` it was read at (409 `CONFLICT` if stale). */
export async function patchSettings(body: {
  changes: SettingChange[];
  reason?: string;
}): Promise<{ updated: Setting[] }> {
  return (await api.patch<{ updated: Setting[] }>('/admin/settings', body)).data;
}
