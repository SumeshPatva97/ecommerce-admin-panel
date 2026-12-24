import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type FormEvent } from 'react';
import { useForm, useWatch, type Path } from 'react-hook-form';

import { Card, TableWrap, td, th } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import type { AdminOrder } from '@/features/orders';
import { applyApiError, type FormProblem } from '@/lib/forms';
import { formatINR, toPaise } from '@/lib/money';

import { computedAmount } from '../actions';
import { createRefund } from '../api';
import { estimateLines, fromPaise, refundableLeft, refundableLines } from '../format';
import { useRefundCache } from '../hooks';
import { REFUND_METHOD_LABELS, REFUND_REASONS } from '../labels';
import { createSchema, type CreateValues } from '../schemas';
import { CREATE_METHODS, type CreateRefundBody, type RefundDetail } from '../types';
import { ActionDialog, TextAreaField } from './PaymentBits';

type Review = { body: CreateRefundBody; amount: string; changedFrom: string | null };

const STATIC_FIELDS = ['scope', 'restock', 'shippingRefund', 'method', 'reasonCode', 'reason'];

/**
 * A staff refund request for one order (`POST /admin/refunds`). The staff member reviews the
 * amount before it is sent; that amount goes with the request, so the API creates the refund only
 * for the figure they confirmed (422 AMOUNT_MISMATCH otherwise — the screen then shows the API's
 * figure for a new confirmation). The refund starts as REQUESTED and someone else approves it.
 */
export function CreateRefundForm({
  order,
  onCreated,
}: {
  order: AdminOrder;
  onCreated: (refund: RefundDetail) => void;
}) {
  const withReauth = useReauth();
  const cache = useRefundCache();
  const left = refundableLeft(order);
  const lines = refundableLines(order);
  const cod = order.paymentMethod === 'COD';
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [reviewProblem, setReviewProblem] = useState<FormProblem | null>(null);
  const [sending, setSending] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<CreateValues>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      scope: 'FULL',
      quantities: Object.fromEntries(lines.map(({ line }) => [line.id, ''])),
      restock: false,
      shippingRefund: '',
      method: cod ? 'BANK_TRANSFER' : 'ORIGINAL_PAYMENT_METHOD',
      reasonCode: '',
      reason: '',
    },
  });
  const scope = useWatch({ control, name: 'scope' });
  const quantities = useWatch({ control, name: 'quantities' });
  const shippingRefund = useWatch({ control, name: 'shippingRefund' });

  if (left === null) {
    return (
      <FormAlert tone="info">
        This order has no captured payment, so there is nothing to refund.
      </FormAlert>
    );
  }
  if (left === 0) {
    return (
      <FormAlert tone="info">
        Nothing is left to refund on this order. Open refunds are listed under Refunds.
      </FormAlert>
    );
  }

  const picked = lines
    .map(({ line }) => ({ orderItemId: line.id, quantity: Number(quantities[line.id] ?? '') }))
    .filter((p) => Number.isInteger(p.quantity) && p.quantity > 0);
  const shippingPaise = /^\d{1,10}(\.\d{1,2})?$/.test(shippingRefund.trim())
    ? (toPaise(shippingRefund.trim()) ?? 0)
    : 0;
  const estimate = scope === 'FULL' ? left : estimateLines(order, picked, fromPaise(shippingPaise));

  const qtyField = (id: string) => `quantities.${id}` as Path<CreateValues>;

  const submit = handleSubmit((values) => {
    setProblem(null);
    let bad = false;
    if (values.scope === 'ITEMS') {
      for (const { line, left: max } of lines) {
        const raw = (values.quantities[line.id] ?? '').trim();
        if (raw === '') continue;
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 0 || n > max) {
          setError(qtyField(line.id), {
            type: 'manual',
            message: `Enter a whole number from 0 to ${max}.`,
          });
          bad = true;
        }
      }
    }
    if (bad) return;
    const method = cod ? 'BANK_TRANSFER' : values.method;
    const body: CreateRefundBody = {
      orderId: order.id,
      method,
      reasonCode: values.reasonCode,
      reason: values.reason.trim(),
    };
    if (values.scope === 'ITEMS') {
      body.items = picked.map((p) => ({ ...p, restock: values.restock }));
      if (shippingPaise > 0) body.shippingRefund = fromPaise(shippingPaise);
    }
    if (estimate <= 0) {
      setProblem({ message: 'The refund amount must be more than zero.', requestId: null });
      return;
    }
    if (estimate > left) {
      setProblem({
        message: `The refund cannot be more than ${formatINR(fromPaise(left))}, the amount left.`,
        requestId: null,
      });
      return;
    }
    setReviewProblem(null);
    setReview({ body, amount: fromPaise(estimate), changedFrom: null });
  });

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (review === null || sending) return;
    setSending(true);
    setReviewProblem(null);
    // One key per attempt; `withReauth` repeats this same attempt with it.
    const key = crypto.randomUUID();
    const body = { ...review.body, amount: review.amount };
    try {
      const fresh = await withReauth(() => createRefund(body, key));
      cache.set(fresh);
      setReview(null);
      onCreated(fresh);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      const computed = computedAmount(error);
      if (computed !== null) {
        setReview({ body: review.body, amount: computed, changedFrom: review.amount });
        return;
      }
      setReview(null);
      const aliases: Record<string, Path<CreateValues>> = { orderId: 'scope', amount: 'scope' };
      (review.body.items ?? []).forEach((item, index) => {
        aliases[`items[${index}].quantity`] = qtyField(item.orderItemId);
        aliases[`items[${index}]`] = qtyField(item.orderItemId);
      });
      const fields = [
        ...STATIC_FIELDS,
        ...(review.body.items ?? []).map((i) => qtyField(i.orderItemId)),
      ] as Path<CreateValues>[];
      setProblem(applyApiError(error, setError, fields, aliases));
    } finally {
      setSending(false);
    }
  };

  const methodLabel = REFUND_METHOD_LABELS[review?.body.method ?? 'ORIGINAL_PAYMENT_METHOD'];

  return (
    <>
      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-6">
        <FormAlert problem={problem} />
        <Card title="What to refund">
          <fieldset>
            <legend className="sr-only">What to refund</legend>
            <div className="space-y-2 text-sm">
              <label className="flex min-h-11 items-center gap-3">
                <input type="radio" value="FULL" {...register('scope')} />
                Everything left ({formatINR(fromPaise(left))})
              </label>
              <label className="flex min-h-11 items-center gap-3">
                <input type="radio" value="ITEMS" {...register('scope')} />
                Chosen items
              </label>
            </div>
            {errors.scope?.message !== undefined && (
              <p className="mt-1.5 text-[13px] text-danger-600">{errors.scope.message}</p>
            )}
          </fieldset>
          {scope === 'ITEMS' && (
            <div className="mt-4 space-y-4">
              <TableWrap label="Items to refund">
                <thead>
                  <tr>
                    <th className={th}>Item</th>
                    <th className={th}>Line total</th>
                    <th className={th}>Can refund</th>
                    <th className={th}>Refund qty</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map(({ line, left: max }) => {
                    const error = (
                      errors.quantities as Record<string, { message?: string }> | undefined
                    )?.[line.id]?.message;
                    const name = `${line.productName}${line.variantName !== null ? ` ${line.variantName}` : ''}`;
                    return (
                      <tr key={line.id}>
                        <td className={td}>
                          <div className="font-semibold">{line.productName}</div>
                          {line.variantName !== null && (
                            <div className="text-ink-600">{line.variantName}</div>
                          )}
                          <div className="text-ink-600">SKU {line.sku}</div>
                        </td>
                        <td className={td}>
                          {formatINR(line.lineTotal)}
                          <div className="text-ink-600">for {line.quantity}</div>
                        </td>
                        <td className={td}>{max}</td>
                        <td className={td}>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={max}
                            step={1}
                            aria-label={`Quantity to refund of ${name}`}
                            aria-invalid={error !== undefined ? true : undefined}
                            aria-describedby={
                              error !== undefined ? `qty-${line.id}-error` : undefined
                            }
                            className="h-11 w-20 rounded-sm border border-line-400 bg-white px-2 text-base"
                            {...register(qtyField(line.id))}
                          />
                          {error !== undefined && (
                            <p
                              id={`qty-${line.id}-error`}
                              className="mt-1 text-[13px] text-danger-600"
                            >
                              {error}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableWrap>
              <TextField
                label="Shipping and charges to refund (₹)"
                inputMode="decimal"
                className="max-w-xs"
                error={errors.shippingRefund?.message}
                {...register('shippingRefund')}
              />
              <CheckboxField
                label="The items are coming back (a note only; stock is not changed here)"
                {...register('restock')}
              />
            </div>
          )}
          <p className="mt-4 text-[13px] text-ink-600">
            Refunds already requested count against what is left. The API works out the final amount
            and you confirm it before anything is created.
          </p>
        </Card>

        <Card title="How and why">
          <div className="space-y-4">
            {cod ? (
              <p className="text-sm">
                Refund to: <strong>{REFUND_METHOD_LABELS.BANK_TRANSFER}</strong> (cash on delivery
                orders are refunded by bank transfer; finance arranges the payout).
              </p>
            ) : (
              <SelectField
                label="Refund to"
                required
                error={errors.method?.message}
                {...register('method')}
              >
                {CREATE_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {REFUND_METHOD_LABELS[m]}
                  </option>
                ))}
              </SelectField>
            )}
            <SelectField
              label="Reason"
              required
              error={errors.reasonCode?.message}
              {...register('reasonCode')}
            >
              <option value="">Choose a reason</option>
              {REFUND_REASONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </SelectField>
            <TextAreaField
              label="Details"
              required
              maxLength={500}
              hint="Kept with the refund and in the audit log."
              error={errors.reason?.message}
              {...register('reason')}
            />
          </div>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-base" aria-live="polite">
            Refund amount (estimate): <strong>{formatINR(fromPaise(Math.max(0, estimate)))}</strong>
          </p>
          <Button type="submit">Review refund</Button>
        </div>
      </form>
      {review !== null && (
        <ActionDialog
          title={`Request a refund of ${formatINR(review.amount)}?`}
          consequences={[
            `Order ${order.orderNumber} · refund to: ${methodLabel}.`,
            'The refund is created as Requested. No money moves until another person approves it.',
            ...(review.body.method === 'BANK_TRANSFER'
              ? ['After approval, finance pays it by bank transfer and marks it completed.']
              : []),
          ]}
          submitLabel={`Request ${formatINR(review.amount)}`}
          problem={reviewProblem}
          busy={sending}
          onSubmit={(event) => void send(event)}
          onClose={() => setReview(null)}
        >
          {review.changedFrom !== null && (
            <FormAlert tone="info">
              The API worked out {formatINR(review.amount)} for this refund, not{' '}
              {formatINR(review.changedFrom)}. Check the amount and confirm again.
            </FormAlert>
          )}
        </ActionDialog>
      )}
    </>
  );
}
