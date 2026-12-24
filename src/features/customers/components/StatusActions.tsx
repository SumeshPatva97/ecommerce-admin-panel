import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/Button';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { setCustomerStatus } from '../api';
import { isStaleStatus } from '../format';
import { useCustomerCache } from '../hooks';
import { STATUS_ACTIONS, statusTargets } from '../labels';
import { statusSchema, type StatusValues } from '../schemas';
import type { CustomerDetail, StatusTarget } from '../types';
import { ActionDialog, TextAreaField } from './CustomerBits';

export type CustomerNotice = { tone: 'success' | 'error'; text: string } | null;

const STALE_MESSAGE =
  'This account changed meanwhile. The latest version is loaded now; check it and try again.';

function doneText(target: StatusTarget, sessionsRevoked: number): string {
  const base = STATUS_ACTIONS[target].done;
  if (sessionsRevoked === 0) return base;
  return `${base} ${sessionsRevoked} active ${sessionsRevoked === 1 ? 'session was' : 'sessions were'} ended.`;
}

type DialogProps = {
  customer: CustomerDetail;
  target: StatusTarget;
  onDone: (notice: CustomerNotice) => void;
  onClose: () => void;
};

/**
 * One status change with its reason: re-authentication when the API asks, then a reload. A 409
 * means the account moved meanwhile: it is reloaded and the page says so (the dialog closes).
 */
function StatusDialog({ customer, target, onDone, onClose }: DialogProps) {
  const withReauth = useReauth();
  const cache = useCustomerCache();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const action = STATUS_ACTIONS[target];
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<StatusValues>({
    resolver: zodResolver(statusSchema),
    defaultValues: { reason: '' },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const result = await withReauth(() =>
        setCustomerStatus(customer.id, { status: target, reason: values.reason.trim() }),
      );
      await cache.refresh(customer.id).catch(() => undefined);
      onDone({ tone: 'success', text: doneText(target, result.sessionsRevoked) });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (isStaleStatus(error)) {
        await cache.refresh(customer.id).catch(() => undefined);
        onDone({ tone: 'error', text: STALE_MESSAGE });
        return;
      }
      setProblem(applyApiError(error, setError, ['reason']));
    }
  });

  return (
    <ActionDialog
      title={`${action.label}?`}
      consequences={action.consequences}
      submitLabel={action.label}
      problem={problem}
      busy={isSubmitting}
      danger={action.danger}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <TextAreaField
        label="Reason"
        required
        maxLength={500}
        hint="Kept in the audit log. The customer is not told."
        error={errors.reason?.message}
        {...register('reason')}
      />
    </ActionDialog>
  );
}

/** Status buttons for staff with `customers.update`; nothing otherwise. */
export function CustomerStatusActions({
  customer,
  onNotice,
}: {
  customer: CustomerDetail;
  onNotice: (notice: CustomerNotice) => void;
}) {
  const canUpdate = usePermission('customers.update');
  const [pending, setPending] = useState<StatusTarget | null>(null);
  const targets = canUpdate ? statusTargets(customer.status) : [];
  if (targets.length === 0) return null;

  const open = (target: StatusTarget) => {
    onNotice(null);
    setPending(target);
  };
  const done = (notice: CustomerNotice) => {
    setPending(null);
    onNotice(notice);
  };

  return (
    <section aria-label="Account actions" className="mb-6">
      <div className="flex flex-wrap gap-3">
        {targets.map((to) => (
          <Button
            key={to}
            size="sm"
            variant={STATUS_ACTIONS[to].danger ? 'secondary' : 'primary'}
            onClick={() => open(to)}
          >
            {STATUS_ACTIONS[to].label}
          </Button>
        ))}
      </div>
      {customer.status === 'PENDING_VERIFICATION' && (
        <p className="mt-2 text-sm text-ink-600">
          The account becomes active when the customer verifies their email.
        </p>
      )}
      {pending !== null && (
        <StatusDialog
          customer={customer}
          target={pending}
          onDone={done}
          onClose={() => setPending(null)}
        />
      )}
    </section>
  );
}
