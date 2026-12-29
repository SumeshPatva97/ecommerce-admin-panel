import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import {
  useForm,
  useWatch,
  type FieldValues,
  type Path,
  type UseFormSetError,
} from 'react-hook-form';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { CheckboxField, SelectField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { formatINR } from '@/lib/money';
import { usePermission } from '@/lib/permissions';

import { conflictText, isPaid, isStaleState, liveShipments, orderActions } from '../actions';
import { approveCancellation, cancelOrder, changeOrderStatus, rejectCancellation } from '../api';
import { useOrderCache } from '../hooks';
import { CANCEL_REASON_LABELS, REFUND_METHOD_LABELS, STATUS_ACTIONS, words } from '../labels';
import {
  approveSchema,
  cancelSchema,
  statusSchema,
  type ApproveValues,
  type CancelValues,
  type StatusValues,
} from '../schemas';
import {
  CANCEL_REASONS,
  REFUND_METHODS,
  type AdminOrder,
  type CancelReason,
  type CancelRefundMethod,
  type CancelResult,
  type StatusTarget,
} from '../types';
import { ActionDialog, TextAreaField } from './OrderBits';

export type OrderNotice = { tone: 'success' | 'error'; text: string } | null;

type Pending = StatusTarget | 'cancel' | 'approve' | 'reject' | null;

type DialogProps = {
  order: AdminOrder;
  onDone: (notice: OrderNotice) => void;
  onClose: () => void;
};

function cancelNotice(result: CancelResult): string {
  const parts = ['Order cancelled.'];
  if (result.stock.restored) parts.push('Stock was restored.');
  if (result.refund !== null) {
    parts.push(
      `Refund ${result.refund.refundNumber} for ${formatINR(result.refund.amount)} created (${words(result.refund.status).toLowerCase()}).`,
    );
  }
  if (result.creditNote !== null) {
    parts.push(`Credit note ${result.creditNote.invoiceNumber} issued.`);
  }
  return parts.join(' ');
}

/**
 * Runs an order change: re-authentication when asked, then the cache. A 409 transition error
 * means the order moved meanwhile, or that the change is not possible now: the order is reloaded
 * and the page says which (the dialog closes).
 */
function useRunChange(order: AdminOrder, onDone: DialogProps['onDone']) {
  const withReauth = useReauth();
  const cache = useOrderCache();
  return async <T extends FieldValues>(
    operation: () => Promise<OrderNotice>,
    setError: UseFormSetError<T>,
    fields: readonly Path<T>[],
    aliases?: Readonly<Record<string, Path<T>>>,
  ): Promise<FormProblem | null> => {
    try {
      onDone(await withReauth(operation));
      return null;
    } catch (error) {
      if (error instanceof ReauthCancelled) return null;
      if (isStaleState(error)) {
        await cache.refresh(order.id).catch(() => undefined);
        onDone({ tone: 'error', text: conflictText(error, order) });
        return null;
      }
      return applyApiError(error, setError, fields, aliases);
    }
  };
}

function StatusDialog({ order, target, onDone, onClose }: DialogProps & { target: StatusTarget }) {
  const cache = useOrderCache();
  const run = useRunChange(order, onDone);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const needsShipment = target === 'SHIPPED' || target === 'OUT_FOR_DELIVERY';
  const shipments = needsShipment
    ? liveShipments(order).filter((s) => target !== 'SHIPPED' || s.awb !== null)
    : [];
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<StatusValues>({
    resolver: zodResolver(statusSchema),
    defaultValues: { note: '', shipmentId: shipments[0]?.id ?? '' },
  });
  const action = STATUS_ACTIONS[target];

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const note = values.note.trim();
    const failure = await run(
      async () => {
        const fresh = await changeOrderStatus(order.id, {
          status: target,
          ...(note !== '' ? { note } : {}),
          ...(needsShipment && values.shipmentId !== '' ? { shipmentId: values.shipmentId } : {}),
        });
        cache.set(fresh);
        return { tone: 'success', text: `Order marked ${words(target).toLowerCase()}.` };
      },
      setError,
      shipments.length > 1 ? ['note', 'shipmentId'] : ['note'],
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title={`${action.label}?`}
      consequences={action.consequences}
      submitLabel={action.label}
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      {shipments.length > 1 && (
        <SelectField
          label="Shipment"
          required
          error={errors.shipmentId?.message}
          {...register('shipmentId')}
        >
          {shipments.map((s) => (
            <option key={s.id} value={s.id}>
              {s.shipmentNumber}
              {s.awb !== null ? ` · AWB ${s.awb}` : ''}
            </option>
          ))}
        </SelectField>
      )}
      <TextAreaField
        label="Note"
        maxLength={1000}
        hint="The customer can see this note in their order history."
        error={errors.note?.message}
        {...register('note')}
      />
    </ActionDialog>
  );
}

function CancelDialog({ order, onDone, onClose }: DialogProps) {
  const run = useRunChange(order, onDone);
  const cache = useOrderCache();
  const paid = isPaid(order);
  const invoiced = order.invoices.some((i) => i.type === 'TAX_INVOICE');
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CancelValues>({
    resolver: zodResolver(cancelSchema),
    defaultValues: {
      reasonCode: '',
      comment: '',
      refundInitiate: true,
      refundMethod: '',
      restock: true,
      notifyCustomer: true,
    },
  });
  const refundInitiate = useWatch({ control, name: 'refundInitiate' });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const failure = await run(
      async () => {
        const result = await cancelOrder(order.id, {
          reasonCode: values.reasonCode as CancelReason,
          comment: values.comment.trim(),
          refund: {
            initiate: values.refundInitiate,
            ...(values.refundMethod !== ''
              ? { method: values.refundMethod as CancelRefundMethod }
              : {}),
          },
          restock: values.restock,
          notifyCustomer: values.notifyCustomer,
        });
        await cache.refresh(order.id);
        return { tone: 'success', text: cancelNotice(result) };
      },
      setError,
      ['reasonCode', 'comment', 'refundInitiate', 'refundMethod', 'restock', 'notifyCustomer'],
      { 'refund.method': 'refundMethod', 'refund.initiate': 'refundInitiate' },
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title={`Cancel order ${order.orderNumber}?`}
      consequences={[
        'The order is cancelled. This cannot be undone.',
        ...(paid ? ['A refund is created; it is approved under Refunds.'] : []),
        ...(invoiced ? ['A credit note is issued against the invoice.'] : []),
      ]}
      submitLabel="Cancel order"
      danger
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <SelectField
        label="Reason"
        required
        error={errors.reasonCode?.message}
        {...register('reasonCode')}
      >
        <option value="">Choose a reason</option>
        {CANCEL_REASONS.map((r) => (
          <option key={r} value={r}>
            {CANCEL_REASON_LABELS[r]}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label="Comment"
        required
        maxLength={500}
        hint="Kept with the order and in the audit log."
        error={errors.comment?.message}
        {...register('comment')}
      />
      {paid && (
        <>
          <CheckboxField
            label="Create a refund"
            error={errors.refundInitiate?.message}
            {...register('refundInitiate')}
          />
          {refundInitiate && (
            <SelectField
              label="Refund to"
              error={errors.refundMethod?.message}
              {...register('refundMethod')}
            >
              <option value="">{REFUND_METHOD_LABELS.ORIGINAL_PAYMENT_METHOD} (default)</option>
              {REFUND_METHODS.filter((m) => m !== 'ORIGINAL_PAYMENT_METHOD').map((m) => (
                <option key={m} value={m}>
                  {REFUND_METHOD_LABELS[m]}
                </option>
              ))}
            </SelectField>
          )}
        </>
      )}
      <CheckboxField
        label="Put the stock back"
        error={errors.restock?.message}
        {...register('restock')}
      />
      <CheckboxField
        label="Tell the customer"
        error={errors.notifyCustomer?.message}
        {...register('notifyCustomer')}
      />
    </ActionDialog>
  );
}

function ApproveDialog({ order, onDone, onClose }: DialogProps) {
  const run = useRunChange(order, onDone);
  const cache = useOrderCache();
  const paid = isPaid(order);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ApproveValues>({
    resolver: zodResolver(approveSchema),
    defaultValues: { comment: '', refundInitiate: true },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const comment = values.comment.trim();
    const failure = await run(
      async () => {
        const result = await approveCancellation(order.id, {
          ...(comment !== '' ? { comment } : {}),
          refund: { initiate: values.refundInitiate },
        });
        await cache.refresh(order.id);
        return { tone: 'success', text: cancelNotice(result) };
      },
      setError,
      ['comment', 'refundInitiate'],
      { 'refund.initiate': 'refundInitiate' },
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title="Approve the cancellation?"
      consequences={[
        'The order is cancelled and the stock is put back.',
        'The customer gets a message.',
        ...(paid ? ['A refund is created; it is approved under Refunds.'] : []),
      ]}
      submitLabel="Approve cancellation"
      danger
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <TextAreaField
        label="Comment"
        maxLength={500}
        error={errors.comment?.message}
        {...register('comment')}
      />
      {paid && (
        <CheckboxField
          label="Create a refund"
          error={errors.refundInitiate?.message}
          {...register('refundInitiate')}
        />
      )}
    </ActionDialog>
  );
}

/**
 * The order's next steps: the status changes the API allows from here, cancel, and the decision
 * on a cancellation request — each only with the permission its route checks.
 */
export function OrderActionBar({
  order,
  onNotice,
}: {
  order: AdminOrder;
  onNotice: (notice: OrderNotice) => void;
}) {
  const canUpdate = usePermission('orders.update');
  const canApprove = usePermission('orders.approve');
  const withReauth = useReauth();
  const cache = useOrderCache();
  const [pending, setPending] = useState<Pending>(null);
  const actions = orderActions(order, (perm) =>
    perm === 'orders.update' ? canUpdate : perm === 'orders.approve' ? canApprove : false,
  );
  const noAwb =
    actions.statusTargets.includes('SHIPPED') && !liveShipments(order).some((s) => s.awb !== null);

  if (actions.statusTargets.length === 0 && !actions.canCancel && !actions.canDecideCancellation) {
    return null;
  }

  const close = () => setPending(null);
  const done = (notice: OrderNotice) => {
    setPending(null);
    onNotice(notice);
  };
  const open = (next: Pending) => {
    onNotice(null);
    setPending(next);
  };

  const dialog = (() => {
    if (pending === null) return null;
    if (pending === 'cancel') return <CancelDialog order={order} onDone={done} onClose={close} />;
    if (pending === 'approve') return <ApproveDialog order={order} onDone={done} onClose={close} />;
    if (pending === 'reject') {
      return (
        <ConfirmDialog
          title="Reject the cancellation?"
          consequences={[
            'The order goes back to Processing.',
            'The customer gets a message with your reason.',
          ]}
          confirmLabel="Reject request"
          withReason
          onClose={close}
          onConfirm={async (reason) => {
            try {
              const fresh = await withReauth(() => rejectCancellation(order.id, reason));
              cache.set(fresh);
              done({ tone: 'success', text: 'Cancellation request rejected.' });
            } catch (error) {
              if (!isStaleState(error)) throw error;
              await cache.refresh(order.id).catch(() => undefined);
              done({ tone: 'error', text: conflictText(error, order) });
            }
          }}
        />
      );
    }
    return <StatusDialog order={order} target={pending} onDone={done} onClose={close} />;
  })();

  return (
    <section aria-label="Order actions" className="mb-6">
      <div className="flex flex-wrap gap-3">
        {actions.statusTargets.map((to) => (
          <Button
            key={to}
            size="sm"
            disabled={to === 'SHIPPED' && noAwb}
            aria-describedby={to === 'SHIPPED' && noAwb ? 'order-awb-hint' : undefined}
            onClick={() => open(to)}
          >
            {STATUS_ACTIONS[to].label}
          </Button>
        ))}
        {actions.canDecideCancellation && (
          <>
            <Button size="sm" variant="danger" onClick={() => open('approve')}>
              Approve cancellation
            </Button>
            <Button size="sm" variant="secondary" onClick={() => open('reject')}>
              Reject cancellation
            </Button>
          </>
        )}
        {actions.canCancel && (
          <Button size="sm" variant="secondary" onClick={() => open('cancel')}>
            Cancel order
          </Button>
        )}
      </div>
      {noAwb && (
        <p id="order-awb-hint" className="mt-2 text-sm text-ink-600">
          To mark it shipped, the order first needs a shipment with an AWB number.
        </p>
      )}
      {dialog}
    </section>
  );
}
