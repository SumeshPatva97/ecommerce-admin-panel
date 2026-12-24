import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';
import { useSessionStore } from '@/stores/sessionStore';

import { detailCode, isStaleState, refundActions, STALE_MESSAGE } from '../actions';
import { approveRefund, completeRefund, rejectRefund, retryRefund } from '../api';
import { istLocalToIso, istNowLocal } from '../format';
import { useRefundCache } from '../hooks';
import { REFUND_METHOD_LABELS } from '../labels';
import {
  approveSchema,
  completeSchema,
  justifiedApproveSchema,
  retrySchema,
  type ApproveValues,
  type CompleteValues,
  type RetryValues,
} from '../schemas';
import { MAX_REFUND_RETRIES, type RefundDetail } from '../types';
import { ActionDialog, TextAreaField } from './PaymentBits';

export type RefundNotice = { tone: 'success' | 'error'; text: string } | null;

type Pending = 'approve' | 'reject' | 'retry' | 'complete' | null;

type DialogProps = {
  refund: RefundDetail;
  onDone: (notice: RefundNotice) => void;
  onClose: () => void;
};

const isGateway = (refund: RefundDetail) => refund.method === 'ORIGINAL_PAYMENT_METHOD';

/** What the answer of approve / retry means for the staff member. */
function outcome(refund: RefundDetail): string {
  switch (refund.status) {
    case 'COMPLETED':
      return 'The payment gateway has paid it back.';
    case 'PROCESSING':
      return isGateway(refund)
        ? 'It is with the payment gateway now.'
        : 'Pay it by bank transfer, then mark it completed.';
    case 'FAILED':
      return `The payment gateway refused it${refund.failureReason !== null ? ` (${refund.failureReason})` : ''}.`;
    case 'APPROVED':
      return 'Pay it by bank transfer, then mark it completed.';
    default:
      return '';
  }
}

const notice = (...parts: (string | null | false)[]): string =>
  parts.filter((p): p is string => typeof p === 'string' && p !== '').join(' ');

/**
 * Runs a refund change: re-authentication when asked, then the cache. A 409 transition error
 * means the refund moved meanwhile: it is reloaded and the page says so (the dialog closes).
 */
function useRunChange(refund: RefundDetail, onDone: DialogProps['onDone']) {
  const withReauth = useReauth();
  const cache = useRefundCache();
  return async <T extends FieldValues>(
    operation: () => Promise<RefundDetail>,
    success: (fresh: RefundDetail) => string,
    setError: UseFormSetError<T>,
    fields: readonly Path<T>[],
  ): Promise<FormProblem | null> => {
    try {
      const fresh = await withReauth(operation);
      cache.set(fresh);
      onDone({ tone: 'success', text: success(fresh) });
      return null;
    } catch (error) {
      if (error instanceof ReauthCancelled) return null;
      if (isStaleState(error)) {
        await cache.refresh(refund).catch(() => undefined);
        onDone({ tone: 'error', text: STALE_MESSAGE });
        return null;
      }
      if (detailCode(error) === 'RETRY_LIMIT_REACHED') {
        await cache.refresh(refund).catch(() => undefined);
      }
      return applyApiError(error, setError, fields);
    }
  };
}

function ApproveDialog({ refund, justify, onDone, onClose }: DialogProps & { justify: boolean }) {
  const run = useRunChange(refund, onDone);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ApproveValues>({
    resolver: zodResolver(justify ? justifiedApproveSchema : approveSchema),
    defaultValues: { note: '' },
  });
  const amount = formatINR(refund.amount);

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const note = values.note.trim();
    // One key per attempt; `withReauth` repeats this same attempt with it.
    const key = crypto.randomUUID();
    const failure = await run(
      () => approveRefund(refund.id, note !== '' ? { note } : {}, key),
      (fresh) =>
        notice(
          `Refund ${fresh.refundNumber} approved.`,
          outcome(fresh),
          fresh.creditNote !== null && `Credit note ${fresh.creditNote.number} issued.`,
        ),
      setError,
      ['note'],
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title={`Approve refund of ${amount}?`}
      consequences={[
        isGateway(refund)
          ? `${amount} is sent back to the customer's original payment method now. This cannot be undone.`
          : `The refund is approved. Finance pays ${amount} by bank transfer and then marks it completed here.`,
        'A credit note is issued if the order has a tax invoice.',
        'The customer gets a message.',
      ]}
      submitLabel={`Approve ${amount}`}
      danger
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <TextAreaField
        label={justify ? 'Justification' : 'Note'}
        required={justify}
        maxLength={500}
        hint={
          justify
            ? 'You requested this refund yourself. Say why you approve it; it is kept in the audit log.'
            : 'Kept in the audit log.'
        }
        error={errors.note?.message}
        {...register('note')}
      />
    </ActionDialog>
  );
}

function RetryDialog({ refund, onDone, onClose }: DialogProps) {
  const run = useRunChange(refund, onDone);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RetryValues>({
    resolver: zodResolver(retrySchema),
    defaultValues: { note: '' },
  });
  const amount = formatINR(refund.amount);
  const attempt = refund.retryCount + 1;

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const note = values.note.trim();
    const key = crypto.randomUUID();
    const failure = await run(
      () => retryRefund(refund.id, note !== '' ? { note } : {}, key),
      (fresh) => notice(`Refund ${fresh.refundNumber} retried.`, outcome(fresh)),
      setError,
      ['note'],
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title={`Retry refund of ${amount}?`}
      consequences={[
        isGateway(refund)
          ? `${amount} is sent to the payment gateway again.`
          : 'The refund goes back to Processing so finance can pay it and mark it completed.',
        `This is retry ${attempt} of ${MAX_REFUND_RETRIES}.`,
      ]}
      submitLabel="Retry refund"
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <TextAreaField
        label="Note"
        maxLength={500}
        hint="Kept in the audit log."
        error={errors.note?.message}
        {...register('note')}
      />
    </ActionDialog>
  );
}

function CompleteDialog({ refund, onDone, onClose }: DialogProps) {
  const run = useRunChange(refund, onDone);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CompleteValues>({
    resolver: zodResolver(completeSchema),
    defaultValues: { utr: '', transferredAt: '', note: '' },
  });
  const amount = formatINR(refund.amount);

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const note = values.note.trim();
    const transferredAt = istLocalToIso(values.transferredAt) ?? values.transferredAt;
    const key = crypto.randomUUID();
    const failure = await run(
      () =>
        completeRefund(
          refund.id,
          { utr: values.utr.trim(), transferredAt, ...(note !== '' ? { note } : {}) },
          key,
        ),
      (fresh) => `Refund ${fresh.refundNumber} marked completed.`,
      setError,
      ['utr', 'transferredAt', 'note'],
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title={`Mark refund of ${amount} completed?`}
      consequences={[
        isGateway(refund)
          ? 'Do this only after the payment gateway confirms the refund was paid. Nothing is sent from here.'
          : `Do this only after ${amount} has reached the customer's bank account. Nothing is sent from here.`,
        'The refund is closed and the order shows it as refunded. This cannot be undone.',
        'The customer gets a message.',
      ]}
      submitLabel="Mark completed"
      danger
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <TextField
        label="UTR or payout reference"
        required
        maxLength={40}
        autoComplete="off"
        error={errors.utr?.message}
        {...register('utr')}
      />
      <TextField
        label="Sent at (India time)"
        type="datetime-local"
        required
        max={istNowLocal()}
        error={errors.transferredAt?.message}
        {...register('transferredAt')}
      />
      <TextAreaField
        label="Note"
        maxLength={500}
        hint="Kept in the audit log."
        error={errors.note?.message}
        {...register('note')}
      />
    </ActionDialog>
  );
}

/**
 * The refund's next steps — each only in the states its route accepts and with the permission
 * it checks. Approve, retry and complete ask for the password again (R-15).
 */
export function RefundActionBar({
  refund,
  onNotice,
}: {
  refund: RefundDetail;
  onNotice: (notice: RefundNotice) => void;
}) {
  const canApprovePerm = usePermission('refunds.approve');
  const canUpdatePerm = usePermission('refunds.update');
  const viewerId = useSessionStore((state) => state.user?.id ?? null);
  const isSuperadmin = useSessionStore((state) => state.user?.isSuperadmin === true);
  const viewer = { id: viewerId, isSuperadmin };
  const withReauth = useReauth();
  const cache = useRefundCache();
  const [pending, setPending] = useState<Pending>(null);
  const actions = refundActions(
    refund,
    (perm) =>
      perm === 'refunds.approve' ? canApprovePerm : perm === 'refunds.update' && canUpdatePerm,
    viewer,
  );
  const any = actions.canApprove || actions.canReject || actions.canRetry || actions.canComplete;
  if (!any && !actions.selfBlocked && !actions.retryLimitReached) return null;

  const close = () => setPending(null);
  const done = (next: RefundNotice) => {
    setPending(null);
    onNotice(next);
  };
  const open = (next: Pending) => {
    onNotice(null);
    setPending(next);
  };
  const amount = formatINR(refund.amount);

  const dialog = (() => {
    switch (pending) {
      case 'approve':
        return (
          <ApproveDialog
            refund={refund}
            justify={actions.needsJustification}
            onDone={done}
            onClose={close}
          />
        );
      case 'retry':
        return <RetryDialog refund={refund} onDone={done} onClose={close} />;
      case 'complete':
        return <CompleteDialog refund={refund} onDone={done} onClose={close} />;
      case 'reject':
        return (
          <ConfirmDialog
            title={`Reject refund of ${amount}?`}
            consequences={[
              'The refund is rejected and nothing is paid. This cannot be undone.',
              'The customer gets a message with your reason.',
            ]}
            confirmLabel="Reject refund"
            withReason
            danger
            onClose={close}
            onConfirm={async (reason) => {
              try {
                const fresh = await withReauth(() => rejectRefund(refund.id, reason));
                cache.set(fresh);
                done({ tone: 'success', text: `Refund ${fresh.refundNumber} rejected.` });
              } catch (error) {
                if (!isStaleState(error)) throw error;
                await cache.refresh(refund).catch(() => undefined);
                done({ tone: 'error', text: STALE_MESSAGE });
              }
            }}
          />
        );
      default:
        return null;
    }
  })();

  return (
    <section aria-label="Refund actions" className="mb-6">
      {any && (
        <div className="flex flex-wrap gap-3">
          {actions.canApprove && (
            <Button size="sm" onClick={() => open('approve')}>
              Approve refund
            </Button>
          )}
          {actions.canReject && (
            <Button size="sm" variant="secondary" onClick={() => open('reject')}>
              Reject refund
            </Button>
          )}
          {actions.canRetry && (
            <Button size="sm" onClick={() => open('retry')}>
              Retry refund
            </Button>
          )}
          {actions.canComplete && (
            <Button size="sm" variant="secondary" onClick={() => open('complete')}>
              Mark completed
            </Button>
          )}
        </div>
      )}
      {actions.selfBlocked && (
        <FormAlert tone="info" className="mt-3">
          You requested this refund, so another person must approve it.
        </FormAlert>
      )}
      {actions.retryLimitReached && (
        <FormAlert tone="info" className="mt-3">
          This refund was retried {MAX_REFUND_RETRIES} times. Escalate it to finance.
        </FormAlert>
      )}
      {actions.canComplete && refund.method === 'BANK_TRANSFER' && (
        <p className="mt-2 text-sm text-ink-600">
          {REFUND_METHOD_LABELS.BANK_TRANSFER}: pay the customer outside the system, then mark it
          completed with the UTR.
        </p>
      )}
      {dialog}
    </section>
  );
}
