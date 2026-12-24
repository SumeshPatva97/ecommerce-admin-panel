import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { isApiError } from '@/lib/apiClient';

export type FormProblem = { message: string; requestId: string | null };

/**
 * Puts an API failure where the visitor can act on it (FRONTEND_STRUCTURE.md §11.4, §14.2 rule
 * 4): a detail that names a field of this form becomes that field's error; anything else comes
 * back as one message for the top of the form. Returns null when every detail found its field.
 * `aliases` maps an API field name to this form's field where the two differ.
 */
export function applyApiError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
  aliases: Readonly<Record<string, Path<T>>> = {},
): FormProblem | null {
  if (!isApiError(error)) {
    return { message: 'Something went wrong. Please try again.', requestId: null };
  }
  if (error.status === 0) {
    return {
      message: 'We could not reach the server. Check your connection and try again.',
      requestId: null,
    };
  }
  if (error.status === 429) {
    return {
      message: 'Too many attempts. Please wait a little and try again.',
      requestId: error.requestId,
    };
  }
  const unmapped: string[] = [];
  let mapped = 0;
  for (const detail of error.details) {
    const wanted = (detail.field !== undefined ? aliases[detail.field] : undefined) ?? detail.field;
    const field = fields.find((name) => name === wanted);
    if (field === undefined) {
      unmapped.push(detail.message);
      continue;
    }
    setError(field, { type: 'server', message: detail.message }, { shouldFocus: mapped === 0 });
    mapped += 1;
  }
  if (mapped > 0 && unmapped.length === 0) return null;
  const message = unmapped.length > 0 ? unmapped.join(' ') : error.message;
  // A server fault is not the visitor's to fix: say so plainly and give the reference.
  return {
    message: error.status >= 500 ? 'Something went wrong on our side. Please try again.' : message,
    requestId: error.status >= 500 ? error.requestId : null,
  };
}

/** The same wording for a failure outside a form (a button, a row action). */
export function toProblem(error: unknown): FormProblem {
  if (!isApiError(error)) {
    return { message: 'Something went wrong. Please try again.', requestId: null };
  }
  if (error.status === 0) {
    return {
      message: 'We could not reach the server. Check your connection and try again.',
      requestId: null,
    };
  }
  if (error.status === 429) {
    return { message: 'Too many attempts. Please wait a little and try again.', requestId: null };
  }
  if (error.status >= 500) {
    return {
      message: 'Something went wrong on our side. Please try again.',
      requestId: error.requestId,
    };
  }
  const details = error.details.map((detail) => detail.message).filter(Boolean);
  return { message: details.length > 0 ? details.join(' ') : error.message, requestId: null };
}
