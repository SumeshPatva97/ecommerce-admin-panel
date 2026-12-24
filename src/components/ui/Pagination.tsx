import { Link } from 'react-router';

import { cn } from '@/lib/cn';

type Props = {
  page: number;
  totalPages: number;
  /** The URL of a page; all filters and the sort are already part of it. */
  hrefFor: (page: number) => string;
  onNavigate?: () => void;
};

const cell =
  'inline-flex h-10 min-w-10 items-center justify-center rounded-sm border border-line-200 bg-white px-3 text-sm text-ink-900 no-underline';

/** Page numbers around the current one, with the first and the last page always present. */
function pageWindow(page: number, totalPages: number): (number | 'gap')[] {
  const wanted = new Set([1, totalPages, page - 1, page, page + 1]);
  const pages = [...wanted].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  for (const n of pages) {
    const previous = out[out.length - 1];
    if (typeof previous === 'number' && n - previous > 1) out.push('gap');
    out.push(n);
  }
  return out;
}

/** Previous / Next with real links, so every page is reachable without JavaScript handlers. */
export function Pagination({ page, totalPages, hrefFor, onNavigate }: Props) {
  if (totalPages <= 1) return null;
  const hasPrev = page > 1;
  const hasNext = page < totalPages;
  return (
    <nav aria-label="Pagination" className="mt-10">
      <ul className="flex flex-wrap items-center justify-center gap-1">
        <li>
          {hasPrev ? (
            <Link to={hrefFor(page - 1)} rel="prev" className={cell} onClick={onNavigate}>
              Previous
            </Link>
          ) : (
            <span aria-disabled="true" className={cn(cell, 'text-line-400')}>
              Previous
            </span>
          )}
        </li>
        {pageWindow(page, totalPages).map((item, index) => (
          <li key={item === 'gap' ? `gap-${index}` : item} className="hidden md:block">
            {item === 'gap' ? (
              <span aria-hidden="true" className="px-1 text-ink-600">
                …
              </span>
            ) : item === page ? (
              <span
                aria-current="page"
                className={cn(cell, 'border-wine-700 bg-wine-700 text-white')}
              >
                <span className="sr-only">Page </span>
                {item}
              </span>
            ) : (
              <Link
                to={hrefFor(item)}
                aria-label={`Page ${item}`}
                className={cell}
                onClick={onNavigate}
              >
                {item}
              </Link>
            )}
          </li>
        ))}
        <li>
          {hasNext ? (
            <Link to={hrefFor(page + 1)} rel="next" className={cell} onClick={onNavigate}>
              Next
            </Link>
          ) : (
            <span aria-disabled="true" className={cn(cell, 'text-line-400')}>
              Next
            </span>
          )}
        </li>
      </ul>
      <p className="mt-4 text-center text-[13px] text-ink-600">
        Page {page} of {totalPages}
      </p>
    </nav>
  );
}
