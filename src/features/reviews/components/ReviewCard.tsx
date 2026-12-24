import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { isNotFound } from '@/lib/apiClient';
import { formatDate, formatDateTime } from '@/lib/dates';
import { toProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { approveReview, deleteReview } from '../api';
import { reviewKeys } from '../keys';
import {
  canApproveFrom,
  canRejectFrom,
  GONE_MESSAGE,
  isStaleReview,
  ratingText,
  REVIEW_STATUS_LABELS,
  REVIEW_STATUS_TONES,
  STALE_MESSAGE,
  type ReviewNotice,
} from '../labels';
import type { AdminReview } from '../types';
import { RejectDialog } from './RejectDialog';

/** Longer texts are cut here, with a button to show the rest. */
const PREVIEW_CHARS = 280;

function Stars({ rating }: { rating: number }) {
  const full = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="tracking-[0.1em] text-gold-500">
        {'★'.repeat(full)}
        <span className="text-line-400">{'★'.repeat(5 - full)}</span>
      </span>
      <span className="sr-only">{ratingText(rating)}</span>
    </span>
  );
}

/** The review text, always as text (never as HTML), cut when long. */
function ReviewText({ text }: { text: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  if (text === null || text === '') return null;
  const long = text.length > PREVIEW_CHARS;
  const shown = long && !expanded ? `${text.slice(0, PREVIEW_CHARS).trimEnd()}…` : text;
  return (
    <div>
      <p id={id} className="whitespace-pre-line break-words text-sm">
        {shown}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((open) => !open)}
          className="mt-1 min-h-11 text-sm text-wine-700 underline"
        >
          {expanded ? 'Show less' : 'Show full review'}
        </button>
      )}
    </div>
  );
}

type Props = {
  review: AdminReview;
  /** The list limited to this review's product, keeping the other filters. */
  productFilterHref: string;
  onNotice: (notice: ReviewNotice) => void;
};

/** One review with its product, customer, order and the moderation buttons allowed. */
export function ReviewCard({ review: r, productFilterHref, onNotice }: Props) {
  const withReauth = useReauth();
  const queryClient = useQueryClient();
  const canApprove = usePermission('reviews.approve');
  const canDelete = usePermission('reviews.delete');
  const canProducts = usePermission('products.view');
  const canCustomers = usePermission('customers.view');
  const canOrders = usePermission('orders.view');
  const [dialog, setDialog] = useState<'reject' | 'delete' | null>(null);
  const [approving, setApproving] = useState(false);
  const headingId = useId();

  const refresh = () => queryClient.invalidateQueries({ queryKey: reviewKeys.lists() });

  /** 409 / 404 mean another moderator was first: reload and say so. True when handled. */
  const handledRace = async (error: unknown): Promise<boolean> => {
    if (!isStaleReview(error) && !isNotFound(error)) return false;
    await refresh().catch(() => undefined);
    onNotice({ tone: 'error', text: isNotFound(error) ? GONE_MESSAGE : STALE_MESSAGE });
    return true;
  };

  const approve = async () => {
    if (approving) return;
    onNotice(null);
    setApproving(true);
    try {
      await withReauth(() => approveReview(r.id));
      await refresh().catch(() => undefined);
      onNotice({ tone: 'success', text: 'Review approved. It now shows on the product page.' });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (await handledRace(error)) return;
      onNotice({ tone: 'error', text: toProblem(error).message });
    } finally {
      setApproving(false);
    }
  };

  const remove = async () => {
    try {
      await withReauth(() => deleteReview(r.id));
    } catch (error) {
      if (await handledRace(error)) return;
      throw error;
    }
    await refresh().catch(() => undefined);
    onNotice({ tone: 'success', text: 'Review deleted.' });
  };

  const showApprove = canApprove && canApproveFrom(r.status);
  const showReject = canApprove && canRejectFrom(r.status);

  return (
    <li>
      <article aria-labelledby={headingId} className="border border-line-200 bg-white p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Stars rating={r.rating} />
          <Badge tone={REVIEW_STATUS_TONES[r.status]}>{REVIEW_STATUS_LABELS[r.status]}</Badge>
        </div>
        <h2 id={headingId} className="mt-2 break-words text-lg">
          {r.title ?? <span className="text-ink-600">No title</span>}
        </h2>
        <div className="mt-1">
          <ReviewText text={r.body} />
        </div>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-ink-600">Product</dt>
          <dd className="min-w-0 break-words">
            {canProducts ? (
              <Link to={`/products/${r.product.id}`}>{r.product.name}</Link>
            ) : (
              r.product.name
            )}
            {r.variantName !== null && <span className="text-ink-600"> · {r.variantName}</span>}
            {' · '}
            <Link to={productFilterHref} className="text-ink-600">
              Only this product
            </Link>
          </dd>
          <dt className="text-ink-600">Customer</dt>
          <dd className="min-w-0 break-words">
            {canCustomers ? (
              <Link to={`/customers/${r.customer.id}`}>{r.customer.name}</Link>
            ) : (
              r.customer.name
            )}
            <span className="block break-all text-ink-600">{r.customer.email}</span>
          </dd>
          <dt className="text-ink-600">Order</dt>
          <dd>
            {canOrders ? (
              <Link to={`/orders?q=${encodeURIComponent(r.orderNumber)}`}>{r.orderNumber}</Link>
            ) : (
              r.orderNumber
            )}
            <span className="text-ink-600"> · Verified purchase</span>
          </dd>
          <dt className="text-ink-600">Written</dt>
          <dd>{formatDate(r.createdAt)}</dd>
          {r.moderatedAt !== null && (
            <>
              <dt className="text-ink-600">Moderated</dt>
              <dd>{formatDateTime(r.moderatedAt)}</dd>
            </>
          )}
        </dl>
        {(showApprove || showReject || canDelete) && (
          <div className="mt-4 flex flex-wrap gap-3">
            {showApprove && (
              <Button size="sm" disabled={approving} onClick={() => void approve()}>
                {approving ? 'Approving…' : 'Approve'}
              </Button>
            )}
            {showReject && (
              <Button
                size="sm"
                variant="secondary"
                disabled={approving}
                onClick={() => {
                  onNotice(null);
                  setDialog('reject');
                }}
              >
                Reject
              </Button>
            )}
            {canDelete && (
              <Button
                size="sm"
                variant="ghost"
                disabled={approving}
                onClick={() => {
                  onNotice(null);
                  setDialog('delete');
                }}
              >
                Delete
              </Button>
            )}
          </div>
        )}
      </article>
      {dialog === 'reject' && (
        <RejectDialog
          review={r}
          refresh={refresh}
          onClose={() => setDialog(null)}
          onDone={(notice) => {
            setDialog(null);
            onNotice(notice);
          }}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title="Delete this review?"
          consequences={[
            'It is removed from the store and from this list.',
            'If it was approved, the product rating is worked out again without it.',
            'A copy of the text stays in the audit log. This cannot be undone here.',
          ]}
          confirmLabel="Delete review"
          danger
          onConfirm={remove}
          onClose={() => setDialog(null)}
        />
      )}
    </li>
  );
}
