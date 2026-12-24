/**
 * A page that is not ready to show: on the very first load while the code of the requested page
 * is fetched (the pages are lazy route modules), and inside the page frame (`compact`) while the
 * session is still being restored.
 */
export function PageLoading({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="status"
      className={
        compact
          ? 'flex min-h-[50vh] items-center justify-center'
          : 'flex min-h-screen items-center justify-center bg-ivory-50'
      }
    >
      <span className="font-body text-sm uppercase tracking-label text-ink-600">Loading…</span>
    </div>
  );
}
