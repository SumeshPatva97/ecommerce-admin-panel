/** Query keys of system settings; they start with `admin` so signing out clears them. */
export const settingsKeys = {
  all: () => ['admin', 'settings'] as const,
  list: () => ['admin', 'settings', 'list'] as const,
};
