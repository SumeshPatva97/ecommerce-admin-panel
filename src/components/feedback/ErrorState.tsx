import { isApiError } from '@/lib/apiClient';

import { Button } from '../ui/Button';

type Props = {
  title?: string;
  error?: unknown;
  onRetry?: () => void;
};

/** A recoverable error: what failed, a retry, and the reference support needs to find the log. */
export function ErrorState({ title = 'We could not load this.', error, onRetry }: Props) {
  const reference = isApiError(error) ? error.requestId : null;
  return (
    <div role="alert" className="mx-auto max-w-md px-4 py-12 text-center">
      <h2 className="text-2xl">{title}</h2>
      <p className="mt-2 text-sm text-ink-600">Please check your connection and try again.</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      )}
      {reference !== null && <p className="mt-4 text-xs text-ink-600">Reference: {reference}</p>}
    </div>
  );
}
