import { Link } from 'react-router';

import { buttonClasses } from '@/components/ui/Button';
import { PageTitle } from '@/components/ui/PageTitle';

/** Shown in place of a module the staff member has no permission for. */
export function ForbiddenContent() {
  return (
    <div className="max-w-xl py-10">
      <PageTitle title="No access" />
      <h1 className="text-3xl">You do not have access to this page</h1>
      <p className="mt-3 text-sm text-ink-600">
        Your role does not include it. Ask a Superadmin if you need it for your work.
      </p>
      <Link to="/" className={buttonClasses({ variant: 'secondary', className: 'mt-6' })}>
        Go to the start page
      </Link>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="max-w-xl py-10">
      <PageTitle title="Not found" />
      <h1 className="text-3xl">Page not found</h1>
      <p className="mt-3 text-sm text-ink-600">The address may be mistyped, or the page moved.</p>
      <Link to="/" className={buttonClasses({ variant: 'secondary', className: 'mt-6' })}>
        Go to the start page
      </Link>
    </div>
  );
}
