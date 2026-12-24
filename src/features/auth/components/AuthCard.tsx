import type { ReactNode } from 'react';

/** The narrow column every auth screen sits in. */
export function AuthCard({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[440px] px-4 py-10 md:py-16">
      <h1 className="text-center text-[32px] leading-tight md:text-[40px]">{title}</h1>
      {intro !== undefined && <p className="mt-3 text-center text-sm text-ink-600">{intro}</p>}
      <div className="mt-8 border border-line-200 bg-white p-6 md:p-8">{children}</div>
    </div>
  );
}
