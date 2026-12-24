import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { PageHeader } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { buttonClasses } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  listReviews,
  REVIEW_VIEW_LABELS,
  REVIEW_VIEWS,
  ReviewCard,
  reviewKeys,
  type ReviewListQuery,
  type ReviewNotice,
  type ReviewView,
} from '@/features/reviews';
import { STALE } from '@/lib/apiClient';
import { cn } from '@/lib/cn';

const BASE = '/reviews';
const FILTER_KEYS = ['q', 'rating', 'productId', 'from', 'to'];
type TextKey = 'q' | 'from' | 'to';
type Draft = Record<TextKey, string>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RATINGS = ['5', '4', '3', '2', '1'];

const inputClass =
  'h-11 rounded-sm border border-line-400 bg-white px-3 text-sm text-ink-900 focus:border-wine-700';

const countText = (n: number) => `${n} ${n === 1 ? 'review' : 'reviews'}`;

/**
 * Only values the API accepts go into the query. The status is always sent: without it the API
 * answers with pending reviews only.
 */
function readQuery(params: URLSearchParams): ReviewListQuery {
  const status: ReviewView = REVIEW_VIEWS.find((v) => v === params.get('status')) ?? 'PENDING';
  const q = params.get('q')?.trim() ?? '';
  const rating = params.get('rating') ?? '';
  const productId = params.get('productId') ?? '';
  const date = (key: 'from' | 'to') => {
    const value = params.get(key)?.trim() ?? '';
    return DATE.test(value) ? { [key]: value } : {};
  };
  return {
    page: Math.max(1, Math.floor(Number(params.get('page'))) || 1),
    status,
    ...(q.length >= 2 ? { q: q.slice(0, 100) } : {}),
    ...(RATINGS.includes(rating) ? { rating: Number(rating) } : {}),
    ...(UUID.test(productId) ? { productId } : {}),
    ...date('from'),
    ...date('to'),
  };
}

const draftOf = (query: Partial<ReviewListQuery>): Draft => ({
  q: query.q ?? '',
  from: query.from ?? '',
  to: query.to ?? '',
});

function hrefWith(params: URLSearchParams, changes: Record<string, string>): string {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value === '' || (key === 'page' && value === '1')) next.delete(key);
    else next.set(key, value);
  }
  const text = next.toString();
  return text === '' ? BASE : `${BASE}?${text}`;
}

/** `/reviews` — moderation queue (ADMIN_SITEMAP A-22): status views, filters, 25 a page. */
export function ReviewListPage() {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const [draft, setDraft] = useState<Draft>(() => draftOf(query));
  const [draftErrors, setDraftErrors] = useState<Partial<Record<TextKey, string>>>({});
  const [notice, setNotice] = useState<ReviewNotice>(null);

  const reviews = useQuery({
    queryKey: reviewKeys.list(query),
    queryFn: ({ signal }) => listReviews(query, signal),
    staleTime: STALE.list,
    placeholderData: keepPreviousData,
  });

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '') next.delete(key);
      else next.set(key, value);
    }
    next.delete('page');
    setNotice(null);
    setParams(next);
  };
  const submitFilters = (event: FormEvent) => {
    event.preventDefault();
    const values: Draft = { q: draft.q.trim(), from: draft.from.trim(), to: draft.to.trim() };
    const errors: Partial<Record<TextKey, string>> = {};
    if (values.q.length === 1) errors.q = 'Enter at least 2 characters.';
    if (values.from !== '' && values.to !== '' && values.from > values.to) {
      errors.to = 'The end date is before the start date.';
    }
    setDraftErrors(errors);
    if (Object.keys(errors).length > 0) return;
    update(values);
  };
  const clearFilters = () => {
    setDraft(draftOf({}));
    setDraftErrors({});
    setNotice(null);
    const next = new URLSearchParams();
    if (query.status !== 'PENDING') next.set('status', query.status);
    setParams(next);
  };
  const filtered = FILTER_KEYS.some((key) => params.get(key));
  const viewHref = (view: ReviewView) =>
    hrefWith(params, { status: view === 'PENDING' ? '' : view, page: '' });

  const textField = (key: TextKey, label: string, props: object = {}, width = '') => {
    const error = draftErrors[key];
    const errorId = `reviews-filter-${key}-error`;
    return (
      <div className="flex max-w-full flex-col gap-1 text-sm">
        <label htmlFor={`reviews-filter-${key}`}>{label}</label>
        <input
          id={`reviews-filter-${key}`}
          value={draft[key]}
          onChange={(event) => setDraft((d) => ({ ...d, [key]: event.target.value }))}
          aria-invalid={error !== undefined ? true : undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
          {...props}
          className={cn(inputClass, width, error !== undefined && 'border-danger-600')}
        />
        {error !== undefined && (
          <p id={errorId} className="max-w-56 text-[13px] text-danger-600">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      <PageHeader title="Reviews" />
      <nav aria-label="Review status" className="mb-4 overflow-x-auto border-b border-line-200">
        <ul className="flex gap-1">
          {REVIEW_VIEWS.map((view) => {
            const active = query.status === view;
            return (
              <li key={view}>
                <Link
                  to={viewHref(view)}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setNotice(null)}
                  className={cn(
                    '-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-4 text-sm no-underline',
                    active
                      ? 'border-wine-700 font-semibold text-wine-800'
                      : 'border-transparent text-ink-600 hover:text-ink-900',
                  )}
                >
                  {REVIEW_VIEW_LABELS[view]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <form
        role="search"
        onSubmit={submitFilters}
        noValidate
        className="mb-4 flex flex-wrap items-start gap-3"
        aria-label="Filter reviews"
      >
        {textField(
          'q',
          'Search',
          { type: 'search', maxLength: 100, placeholder: 'Words in the title or text' },
          'w-72 max-w-full',
        )}
        <label className="flex flex-col gap-1 text-sm">
          Rating
          <select
            value={query.rating === undefined ? '' : String(query.rating)}
            onChange={(event) => update({ rating: event.target.value })}
            className={inputClass}
          >
            <option value="">Any rating</option>
            {RATINGS.map((r) => (
              <option key={r} value={r}>
                {r} {r === '1' ? 'star' : 'stars'}
              </option>
            ))}
          </select>
        </label>
        {textField('from', 'Written from', { type: 'date' })}
        {textField('to', 'Written to', { type: 'date' })}
        <div className="flex gap-3 self-end">
          <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Search
          </button>
          {filtered && (
            <button
              type="button"
              onClick={clearFilters}
              className={buttonClasses({ variant: 'ghost', size: 'sm' })}
            >
              Clear filters
            </button>
          )}
        </div>
      </form>
      {query.productId !== undefined && (
        <p className="mb-4 text-sm">
          Showing reviews of one product.{' '}
          <Link to={hrefWith(params, { productId: '', page: '' })}>Show all products</Link>
        </p>
      )}
      {notice !== null && (
        <FormAlert tone={notice.tone} className="mb-4">
          {notice.text}
        </FormAlert>
      )}

      {reviews.isPending ? (
        <Skeleton className="h-64" />
      ) : reviews.isError ? (
        <ErrorState error={reviews.error} onRetry={() => void reviews.refetch()} />
      ) : reviews.data.items.length === 0 ? (
        <EmptyState
          title={
            filtered
              ? 'No reviews match these filters'
              : query.status === 'PENDING'
                ? 'No reviews are waiting'
                : 'No reviews here'
          }
        >
          {filtered ? 'Try another search or clear the filters.' : null}
        </EmptyState>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-600" aria-live="polite">
            {countText(reviews.data.meta?.totalItems ?? reviews.data.items.length)}
          </p>
          <ul aria-label="Reviews" className="space-y-3">
            {reviews.data.items.map((r) => (
              <ReviewCard
                key={r.id}
                review={r}
                productFilterHref={hrefWith(params, { productId: r.product.id, page: '' })}
                onNotice={setNotice}
              />
            ))}
          </ul>
          <Pagination
            page={query.page}
            totalPages={reviews.data.meta?.totalPages ?? 1}
            hrefFor={(n) => hrefWith(params, { page: String(n) })}
          />
        </>
      )}
    </>
  );
}
