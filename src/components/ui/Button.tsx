import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes, Ref } from 'react';

import { cn } from '@/lib/cn';

/* eslint-disable-next-line react-refresh/only-export-components -- the class recipe is shared with links */
export const buttonClasses = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm border border-transparent font-body font-medium uppercase tracking-label no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-45',
  {
    variants: {
      variant: {
        primary: 'bg-wine-700 text-white hover:bg-wine-800',
        secondary: 'border-wine-700 bg-transparent text-wine-700 hover:bg-wine-50',
        blush: 'bg-blush-200 text-wine-900 hover:bg-blush-300',
        ghost: 'bg-transparent text-ink-900 hover:bg-wine-50',
        light: 'bg-white text-wine-700 hover:bg-wine-50',
        danger: 'bg-danger-600 text-white hover:opacity-90',
      },
      size: {
        sm: 'min-h-9 px-4 text-xs',
        md: 'min-h-12 px-6 text-sm',
        lg: 'min-h-14 px-8 text-sm',
      },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { variant: 'primary', size: 'md', block: false },
  },
);

type Props = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonClasses> & { ref?: Ref<HTMLButtonElement> };

export function Button({ className, variant, size, block, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={cn(buttonClasses({ variant, size, block }), className)}
      {...rest}
    />
  );
}
