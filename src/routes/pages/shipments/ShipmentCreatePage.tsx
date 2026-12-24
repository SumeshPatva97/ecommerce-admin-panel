import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch, type Path } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Card, PageHeader, TableWrap, td, th } from '@/components/admin/Layout';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { CheckboxField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { ReauthCancelled, useReauth } from '@/features/auth';
import {
  addressLines,
  ORDER_STATUS_LABELS,
  orderKeys,
  useOrder,
  type AdminOrder,
} from '@/features/orders';
import {
  canShipOrder,
  createSchema,
  createShipment,
  shipmentKeys,
  unitsLeft,
  useOrderShipments,
  useShipmentCache,
  type CreateShipmentBody,
  type CreateValues,
  type LineLeft,
} from '@/features/shipments';
import { isApiError, isNotFound } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const smallInput =
  'h-11 w-20 rounded-sm border bg-white px-3 font-body text-base text-ink-900 disabled:bg-stone-100';

/** `/shipments/new?orderId=` — a shipment for a packed order, or part of a processing one. */
export function ShipmentCreatePage() {
  const [params] = useSearchParams();
  const orderId = params.get('orderId') ?? '';
  const canSeeOrders = usePermission('orders.view');

  if (!UUID.test(orderId)) {
    return (
      <>
        <PageHeader title="New shipment" back={{ to: '/shipments', label: 'Shipments' }} />
        <EmptyState
          title="Choose an order first"
          action={
            canSeeOrders ? (
              <Link
                to="/orders?status=PACKED"
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                Packed orders
              </Link>
            ) : undefined
          }
        >
          Open a packed order and choose “Create shipment”.
        </EmptyState>
      </>
    );
  }
  if (!canSeeOrders) {
    return (
      <>
        <PageHeader title="New shipment" back={{ to: '/shipments', label: 'Shipments' }} />
        <FormAlert tone="info">
          Creating a shipment needs access to orders as well. Ask a Superadmin if you need it.
        </FormAlert>
      </>
    );
  }
  return <CreateForOrder orderId={orderId} />;
}

function CreateForOrder({ orderId }: { orderId: string }) {
  const order = useOrder(orderId);
  const shipments = useOrderShipments(order.data?.shipments ?? []);
  const header = (
    <PageHeader
      title="New shipment"
      back={{ to: `/orders/${orderId}`, label: order.data?.orderNumber ?? 'Order' }}
    />
  );

  if (order.isPending || (order.isSuccess && shipments.isPending)) {
    return (
      <>
        {header}
        <Skeleton className="h-96" />
      </>
    );
  }
  if (order.isError) {
    if (isNotFound(order.error)) {
      return (
        <>
          {header}
          <EmptyState title="Order not found">The order may have been removed.</EmptyState>
        </>
      );
    }
    return (
      <>
        {header}
        <ErrorState error={order.error} onRetry={() => void order.refetch()} />
      </>
    );
  }
  if (shipments.data === undefined) {
    return (
      <>
        {header}
        <ErrorState error={shipments.error} onRetry={() => void shipments.refetch()} />
      </>
    );
  }
  const o = order.data;
  const lines = unitsLeft(o, shipments.data);
  const blocked = !canShipOrder(o)
    ? `Order ${o.orderNumber} is ${ORDER_STATUS_LABELS[o.status].toLowerCase()}. Shipments can be created for packed orders, or for part of a processing order.`
    : lines.every((l) => l.left === 0)
      ? 'Every item of this order is already in a shipment.'
      : null;

  return (
    <>
      {header}
      <OrderSummary order={o} />
      {blocked !== null ? (
        <FormAlert tone="info" className="mt-6">
          {blocked} <Link to={`/orders/${o.id}`}>Back to the order</Link>
        </FormAlert>
      ) : (
        <CreateForm order={o} lines={lines} />
      )}
    </>
  );
}

function OrderSummary({ order: o }: { order: AdminOrder }) {
  const address = addressLines(o.shippingAddress);
  return (
    <Card title="Order">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-ink-600">Order</dt>
        <dd className="min-w-0">
          <Link to={`/orders/${o.id}`}>{o.orderNumber}</Link> · {ORDER_STATUS_LABELS[o.status]}
        </dd>
        <dt className="text-ink-600">Payment</dt>
        <dd>{o.paymentMethod === 'COD' ? 'Cash on delivery' : 'Online'}</dd>
        <dt className="text-ink-600">Ship to</dt>
        <dd className="min-w-0 break-words">
          {address.length === 0 ? '—' : address.map((line) => <div key={line}>{line}</div>)}
        </dd>
        {o.shippingMethod !== null && (
          <>
            <dt className="text-ink-600">Method</dt>
            <dd>{o.shippingMethod}</dd>
          </>
        )}
      </dl>
    </Card>
  );
}

function CreateForm({ order, lines }: { order: AdminOrder; lines: LineLeft[] }) {
  const navigate = useNavigate();
  const withReauth = useReauth();
  const cache = useShipmentCache();
  const queryClient = useQueryClient();
  const packed = order.status === 'PACKED';
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CreateValues>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      mode: packed ? 'all' : 'choose',
      items: lines.map((l) => ({ orderItemId: l.orderItemId, left: l.left, quantity: '' })),
      createWithProvider: false,
      courier: '',
      awb: '',
      weight: '',
      length: '',
      width: '',
      height: '',
    },
  });
  const mode = useWatch({ control, name: 'mode' });
  const viaPartner = useWatch({ control, name: 'createWithProvider' });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    const chosen = values.items
      .map((item, formIndex) => ({ ...item, formIndex }))
      .filter((item) => item.quantity !== '' && Number(item.quantity) > 0);
    const hasBox = values.length !== '';
    const body: CreateShipmentBody = {
      orderId: order.id,
      ...(values.mode === 'choose'
        ? {
            items: chosen.map((i) => ({
              orderItemId: i.orderItemId,
              quantity: Number(i.quantity),
            })),
          }
        : {}),
      createWithProvider: values.createWithProvider,
      ...(!values.createWithProvider
        ? {
            courier: values.courier,
            ...(values.awb !== '' ? { awb: values.awb.toUpperCase() } : {}),
          }
        : {}),
      packageWeightGrams: Number(values.weight),
      ...(hasBox
        ? {
            dimensionsCm: {
              l: Number(values.length),
              w: Number(values.width),
              h: Number(values.height),
            },
          }
        : {}),
    };
    // The API names a line by its place in the list sent (`items[0].quantity`).
    const aliases: Record<string, Path<CreateValues>> = {
      packageWeightGrams: 'weight',
      'dimensionsCm.l': 'length',
      'dimensionsCm.w': 'width',
      'dimensionsCm.h': 'height',
    };
    chosen.forEach((item, sent) => {
      aliases[`items[${sent}].quantity`] = `items.${item.formIndex}.quantity`;
    });
    try {
      const created = await withReauth(() => createShipment(body));
      cache.set(created);
      await navigate(`/shipments/${created.id}`, {
        replace: true,
        state: { created: `Shipment ${created.shipmentNumber} created.` },
      });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (isApiError(error) && error.status === 409) {
        // The order or its shipments moved: load them again so the form shows what is left.
        void queryClient.invalidateQueries({ queryKey: orderKeys.detail(order.id) });
        void queryClient.invalidateQueries({ queryKey: shipmentKeys.all() });
      }
      setProblem(
        applyApiError(
          error,
          setError,
          [
            'courier',
            'awb',
            'weight',
            'length',
            'width',
            'height',
            ...values.items.map((_, i) => `items.${i}.quantity` as const),
          ],
          aliases,
        ),
      );
    }
  });

  const itemsError = errors.items?.message ?? errors.items?.root?.message;

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="mt-6 space-y-6">
      <FormAlert problem={problem} />
      <Card title="Items">
        <fieldset className="mb-4 space-y-2">
          <legend className="mb-2 text-sm font-medium text-ink-900">What to ship</legend>
          {packed && (
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="radio"
                value="all"
                className="h-5 w-5 accent-wine-700"
                {...register('mode')}
              />
              Everything not yet in a shipment
            </label>
          )}
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="radio"
              value="choose"
              className="h-5 w-5 accent-wine-700"
              {...register('mode')}
            />
            Only the items I choose (split shipment)
          </label>
          {!packed && (
            <p className="text-[13px] text-ink-600">
              The order is still processing, so only part of it can ship now.
            </p>
          )}
        </fieldset>
        <TableWrap label="Items to ship">
          <thead>
            <tr>
              <th className={th}>Product</th>
              <th className={th}>Ordered</th>
              <th className={th}>Left to ship</th>
              {mode === 'choose' && <th className={th}>Ship now</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const error = errors.items?.[index]?.quantity?.message;
              const errorId = `ship-qty-${index}-error`;
              return (
                <tr key={line.orderItemId}>
                  <td className={td}>
                    {line.productName}
                    <div className="text-ink-600">
                      {[line.variantName, `SKU ${line.sku}`].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td className={td}>{line.ordered}</td>
                  <td className={td}>{line.left}</td>
                  {mode === 'choose' && (
                    <td className={td}>
                      {line.left === 0 ? (
                        '—'
                      ) : (
                        <>
                          <input
                            inputMode="numeric"
                            aria-label={`Ship now: ${line.productName}${line.variantName !== null ? ` ${line.variantName}` : ''}`}
                            aria-invalid={error !== undefined ? true : undefined}
                            aria-describedby={error !== undefined ? errorId : undefined}
                            placeholder="0"
                            className={cn(
                              smallInput,
                              error !== undefined ? 'border-danger-600' : 'border-line-400',
                            )}
                            {...register(`items.${index}.quantity`)}
                          />
                          {error !== undefined && (
                            <p id={errorId} className="mt-1.5 text-[13px] text-danger-600">
                              {error}
                            </p>
                          )}
                        </>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
        {mode === 'choose' && itemsError !== undefined && (
          <p role="alert" className="mt-2 text-[13px] text-danger-600">
            {itemsError}
          </p>
        )}
      </Card>

      <Card title="Booking">
        <div className="space-y-4">
          <CheckboxField
            label="Book with the shipping partner (it gives the courier and the AWB)"
            {...register('createWithProvider')}
          />
          {!viaPartner && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Courier"
                required
                maxLength={30}
                autoComplete="off"
                error={errors.courier?.message}
                {...register('courier')}
              />
              <TextField
                label="AWB number"
                maxLength={30}
                autoComplete="off"
                hint="Without it the shipment stays pending until you add one."
                error={errors.awb?.message}
                {...register('awb')}
              />
            </div>
          )}
        </div>
      </Card>

      <Card title="Package">
        <div className="space-y-4">
          <TextField
            label="Weight (grams)"
            required
            inputMode="numeric"
            className="max-w-48"
            error={errors.weight?.message}
            {...register('weight')}
          />
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink-900">
              Size in cm <span className="font-normal text-ink-600">(give all three or none)</span>
            </legend>
            <div className="grid grid-cols-3 gap-3 sm:max-w-md">
              <TextField
                label="Length"
                inputMode="decimal"
                error={errors.length?.message}
                {...register('length')}
              />
              <TextField
                label="Width"
                inputMode="decimal"
                error={errors.width?.message}
                {...register('width')}
              />
              <TextField
                label="Height"
                inputMode="decimal"
                error={errors.height?.message}
                {...register('height')}
              />
            </div>
          </fieldset>
          <p className="text-[13px] text-ink-600">
            Weight and size go to the shipping partner and the audit log; they are not shown on the
            shipment later.
          </p>
        </div>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Creating…' : 'Create shipment'}
        </Button>
        <Link
          to={`/orders/${order.id}`}
          className={buttonClasses({ variant: 'secondary' })}
          aria-disabled={isSubmitting}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
