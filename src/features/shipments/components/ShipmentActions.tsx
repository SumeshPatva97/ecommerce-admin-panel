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
import { SelectField, TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { isFirstDispatch, isStaleShipment, shipmentActions, STALE_MESSAGE } from '../actions';
import { addTrackingEvent, updateShipment } from '../api';
import { useShipmentCache } from '../hooks';
import { SHIPMENT_STATUS_LABELS, statusConsequences } from '../labels';
import {
  courierSchema,
  statusSchema,
  trackingSchema,
  type CourierValues,
  type StatusValues,
  type TrackingValues,
} from '../schemas';
import type { AdminShipment, ShipmentStatus, UpdateShipmentBody } from '../types';
import { ActionDialog, TextAreaField } from './ShipmentBits';

export type ShipmentNotice = { tone: 'success' | 'error'; text: string } | null;

type Pending = 'status' | 'courier' | 'event' | 'cancel' | null;

type DialogProps = {
  shipment: AdminShipment;
  onDone: (notice: ShipmentNotice) => void;
  onClose: () => void;
};

/** "2026-12-24T11:30" in the browser's time, for a `datetime-local` field. */
function localNow(): string {
  const now = new Date();
  now.setSeconds(0, 0);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * Runs a shipment change: re-authentication when asked, then the cache. A 409 means the shipment
 * moved meanwhile: it is reloaded and the page says so (the dialog closes).
 */
function useRunChange(shipment: AdminShipment, onDone: DialogProps['onDone']) {
  const withReauth = useReauth();
  const cache = useShipmentCache();
  return async <T extends FieldValues>(
    operation: () => Promise<ShipmentNotice>,
    setError: UseFormSetError<T>,
    fields: readonly Path<T>[],
  ): Promise<FormProblem | null> => {
    try {
      onDone(await withReauth(operation));
      return null;
    } catch (error) {
      if (error instanceof ReauthCancelled) return null;
      if (isStaleShipment(error)) {
        await cache.refresh(shipment).catch(() => undefined);
        onDone({ tone: 'error', text: STALE_MESSAGE });
        return null;
      }
      return applyApiError(error, setError, fields);
    }
  };
}

function StatusDialog({
  shipment,
  targets,
  onDone,
  onClose,
}: DialogProps & { targets: ShipmentStatus[] }) {
  const cache = useShipmentCache();
  const run = useRunChange(shipment, onDone);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<StatusValues>({
    resolver: zodResolver(statusSchema),
    defaultValues: { status: targets.length === 1 ? (targets[0] ?? '') : '', note: '' },
  });
  const watched = useWatch({ control, name: 'status' });
  const chosen = targets.find((to) => to === watched);

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const to = values.status as ShipmentStatus;
    const note = values.note.trim();
    const failure = await run(
      async () => {
        const fresh = await updateShipment(shipment.id, {
          status: to,
          ...(note !== '' ? { note } : {}),
        });
        cache.set(fresh);
        return {
          tone: 'success',
          text: `Shipment marked ${SHIPMENT_STATUS_LABELS[to].toLowerCase()}.`,
        };
      },
      setError,
      ['status', 'note'],
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title={`Change the status of ${shipment.shipmentNumber}?`}
      consequences={
        chosen === undefined
          ? []
          : statusConsequences(
              chosen,
              isFirstDispatch(shipment, chosen),
              shipment.order.orderNumber,
            )
      }
      submitLabel="Change status"
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <SelectField
        label="New status"
        required
        error={errors.status?.message}
        {...register('status')}
      >
        {targets.length > 1 && <option value="">Choose a status</option>}
        {targets.map((to) => (
          <option key={to} value={to}>
            {SHIPMENT_STATUS_LABELS[to]}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label="Note"
        maxLength={1000}
        hint="Kept with the tracking event and in the audit log."
        error={errors.note?.message}
        {...register('note')}
      />
    </ActionDialog>
  );
}

function CourierDialog({ shipment, onDone, onClose }: DialogProps) {
  const cache = useShipmentCache();
  const run = useRunChange(shipment, onDone);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CourierValues>({
    resolver: zodResolver(courierSchema),
    defaultValues: { courier: shipment.courier ?? '', awb: shipment.awb ?? '', note: '' },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const courier = values.courier.trim();
    const awb = values.awb.trim().toUpperCase();
    const note = values.note.trim();
    const body: UpdateShipmentBody = {
      ...(courier !== '' && courier !== shipment.courier ? { courier } : {}),
      ...(awb !== '' && awb !== shipment.awb ? { awb } : {}),
    };
    if (body.courier === undefined && body.awb === undefined) {
      setProblem({ message: 'Change the courier or the AWB first.', requestId: null });
      return;
    }
    const failure = await run(
      async () => {
        const fresh = await updateShipment(shipment.id, {
          ...body,
          ...(note !== '' ? { note } : {}),
        });
        cache.set(fresh);
        return {
          tone: 'success',
          text:
            fresh.status !== shipment.status
              ? `Courier and AWB saved. The shipment is now ${SHIPMENT_STATUS_LABELS[fresh.status].toLowerCase()}.`
              : 'Courier and AWB saved.',
        };
      },
      setError,
      ['courier', 'awb', 'note'],
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title={`Courier and AWB of ${shipment.shipmentNumber}`}
      consequences={[
        'They can change only until the parcel is shipped.',
        ...(shipment.status === 'PENDING'
          ? ['With an AWB, the shipment becomes Ready to ship.']
          : []),
        ...(shipment.bookedVia !== null
          ? [`The booking with the ${shipment.bookedVia} partner is not changed.`]
          : []),
      ]}
      submitLabel="Save"
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <TextField
        label="Courier"
        maxLength={30}
        autoComplete="off"
        error={errors.courier?.message}
        {...register('courier')}
      />
      <TextField
        label="AWB number"
        maxLength={30}
        autoComplete="off"
        hint="6–30 letters or digits."
        error={errors.awb?.message}
        {...register('awb')}
      />
      <TextAreaField
        label="Note"
        maxLength={1000}
        hint="Kept in the audit log."
        error={errors.note?.message}
        {...register('note')}
      />
    </ActionDialog>
  );
}

function TrackingDialog({
  shipment,
  statuses,
  onDone,
  onClose,
}: DialogProps & { statuses: ShipmentStatus[] }) {
  const cache = useShipmentCache();
  const run = useRunChange(shipment, onDone);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<TrackingValues>({
    resolver: zodResolver(trackingSchema),
    defaultValues: {
      status: shipment.status,
      location: '',
      description: '',
      occurredAt: localNow(),
    },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const location = values.location.trim();
    const failure = await run(
      async () => {
        const fresh = await addTrackingEvent(shipment.id, {
          status: values.status,
          ...(location !== '' ? { location } : {}),
          description: values.description.trim(),
          occurredAt: new Date(values.occurredAt).toISOString(),
        });
        cache.set(fresh);
        return {
          tone: 'success',
          text:
            fresh.status !== shipment.status
              ? `Tracking event added. The shipment is now ${SHIPMENT_STATUS_LABELS[fresh.status].toLowerCase()}.`
              : 'Tracking event added.',
        };
      },
      setError,
      ['status', 'location', 'description', 'occurredAt'],
    );
    setProblem(failure);
  });

  return (
    <ActionDialog
      title={`Add a tracking event to ${shipment.shipmentNumber}`}
      consequences={[
        'For couriers that do not send updates themselves.',
        'A newer event with another status also moves the shipment to that status.',
      ]}
      submitLabel="Add event"
      problem={problem}
      busy={isSubmitting}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <SelectField label="Status" required error={errors.status?.message} {...register('status')}>
        {statuses.map((s) => (
          <option key={s} value={s}>
            {SHIPMENT_STATUS_LABELS[s]}
            {s === shipment.status ? ' (current)' : ''}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label="What happened"
        required
        maxLength={500}
        error={errors.description?.message}
        {...register('description')}
      />
      <TextField
        label="Location"
        maxLength={200}
        error={errors.location?.message}
        {...register('location')}
      />
      <TextField
        label="When"
        type="datetime-local"
        required
        hint="Your local time. It cannot be in the future."
        error={errors.occurredAt?.message}
        {...register('occurredAt')}
      />
    </ActionDialog>
  );
}

/**
 * The shipment's next steps, each only with `shipping.update` (the key every change route checks):
 * a status change the API allows from here, a tracking event, courier / AWB before dispatch, and
 * cancel.
 */
export function ShipmentActionBar({
  shipment,
  onNotice,
}: {
  shipment: AdminShipment;
  onNotice: (notice: ShipmentNotice) => void;
}) {
  const canUpdate = usePermission('shipping.update');
  const withReauth = useReauth();
  const cache = useShipmentCache();
  const [pending, setPending] = useState<Pending>(null);
  const actions = shipmentActions(shipment, canUpdate);

  if (
    actions.statusTargets.length === 0 &&
    actions.eventStatuses.length === 0 &&
    !actions.canCancel &&
    !actions.canEditCourier
  ) {
    return null;
  }

  const close = () => setPending(null);
  const done = (notice: ShipmentNotice) => {
    setPending(null);
    onNotice(notice);
  };
  const open = (next: Pending) => {
    onNotice(null);
    setPending(next);
  };
  const props = { shipment, onDone: done, onClose: close };

  const dialog = (() => {
    switch (pending) {
      case 'status':
        return <StatusDialog {...props} targets={actions.statusTargets} />;
      case 'courier':
        return <CourierDialog {...props} />;
      case 'event':
        return <TrackingDialog {...props} statuses={actions.eventStatuses} />;
      case 'cancel':
        return (
          <ConfirmDialog
            title={`Cancel ${shipment.shipmentNumber}?`}
            consequences={[
              'The shipment is cancelled. This cannot be undone.',
              'Its items can go into a new shipment.',
              ...(shipment.bookedVia !== null
                ? [`The booking with the ${shipment.bookedVia} partner is cancelled first.`]
                : []),
            ]}
            confirmLabel="Cancel shipment"
            danger
            withReason
            onClose={close}
            onConfirm={async (reason) => {
              try {
                const fresh = await withReauth(() =>
                  updateShipment(shipment.id, { status: 'CANCELLED', note: reason }),
                );
                cache.set(fresh);
                done({ tone: 'success', text: 'Shipment cancelled.' });
              } catch (error) {
                if (!isStaleShipment(error)) throw error;
                await cache.refresh(shipment).catch(() => undefined);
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
    <section aria-label="Shipment actions" className="mb-6">
      <div className="flex flex-wrap gap-3">
        {actions.statusTargets.length > 0 && (
          <Button size="sm" onClick={() => open('status')}>
            Change status
          </Button>
        )}
        {actions.eventStatuses.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => open('event')}>
            Add tracking event
          </Button>
        )}
        {actions.canEditCourier && (
          <Button
            size="sm"
            variant="secondary"
            aria-describedby={actions.needsAwb ? 'shipment-awb-hint' : undefined}
            onClick={() => open('courier')}
          >
            {shipment.awb === null ? 'Add AWB' : 'Edit courier and AWB'}
          </Button>
        )}
        {actions.canCancel && (
          <Button size="sm" variant="secondary" onClick={() => open('cancel')}>
            Cancel shipment
          </Button>
        )}
      </div>
      {actions.needsAwb && (
        <p id="shipment-awb-hint" className="mt-2 text-sm text-ink-600">
          Add the AWB number before marking it shipped.
        </p>
      )}
      {dialog}
    </section>
  );
}
