import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { useReauth } from '@/features/auth';
import { isApiError } from '@/lib/apiClient';
import { applyApiError, toProblem, type FormProblem } from '@/lib/forms';

import { updateProduct } from './api';
import { useProductCache } from './hooks';
import type { AdminProduct } from './types';

/** Saves part of the product with a stale-write guard and puts the answer into the cache. */
export function useSaveProduct(product: AdminProduct) {
  const withReauth = useReauth();
  const cache = useProductCache();
  return async (body: Record<string, unknown>) => {
    const fresh = await withReauth(() => updateProduct(product.id, body, product.audit.updatedAt));
    cache.set(fresh);
    return fresh;
  };
}

/** 409 from `expectedUpdatedAt`: someone saved the record after it was loaded. */
export const isStaleWrite = (error: unknown): boolean =>
  isApiError(error) &&
  error.status === 409 &&
  error.details.some((detail) => detail.code === 'STALE_WRITE');

const STALE_MESSAGE =
  'Someone else changed this meanwhile. The latest version is loaded now; check it and save again.';

/** Turns a failed save into field errors or one message; reloads after a stale write. */
export function useSaveProblem() {
  const cache = useProductCache();
  return <T extends FieldValues>(
    error: unknown,
    productId: string,
    setError: UseFormSetError<T>,
    fields: readonly Path<T>[],
    aliases?: Readonly<Record<string, Path<T>>>,
  ): FormProblem | null => {
    if (isStaleWrite(error)) {
      cache.refresh(productId).catch(() => undefined);
      return { message: STALE_MESSAGE, requestId: null };
    }
    return applyApiError(error, setError, fields, aliases);
  };
}

/** The same for a failure outside a form (a button, a row action). */
export function useActionProblem() {
  const cache = useProductCache();
  return (error: unknown, productId: string): FormProblem => {
    if (isStaleWrite(error)) {
      cache.refresh(productId).catch(() => undefined);
      return { message: STALE_MESSAGE, requestId: null };
    }
    return toProblem(error);
  };
}
