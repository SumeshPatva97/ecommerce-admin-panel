/**
 * Query keys of banners and CMS. Every key starts with `admin` (PRIVATE_ROOT), so signing out
 * drops them from the cache with the rest of the staff data.
 */
export const cmsKeys = {
  all: () => ['admin', 'cms'] as const,
  banners: {
    all: () => ['admin', 'cms', 'banners'] as const,
    list: (query: object) => ['admin', 'cms', 'banners', 'list', query] as const,
    detail: (id: string) => ['admin', 'cms', 'banners', 'detail', id] as const,
  },
  pages: {
    all: () => ['admin', 'cms', 'pages'] as const,
    list: (query: object) => ['admin', 'cms', 'pages', 'list', query] as const,
    detail: (id: string) => ['admin', 'cms', 'pages', 'detail', id] as const,
  },
  blocks: {
    all: () => ['admin', 'cms', 'blocks'] as const,
    list: (query: object) => ['admin', 'cms', 'blocks', 'list', query] as const,
    detail: (id: string) => ['admin', 'cms', 'blocks', 'detail', id] as const,
  },
  categoryOptions: () => ['admin', 'cms', 'category-options'] as const,
};
