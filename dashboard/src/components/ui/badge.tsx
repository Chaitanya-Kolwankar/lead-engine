import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap [&_svg]:size-3', {
  variants: {
    tone: {
      neutral: 'border-white/10 bg-white/5 text-foreground/80',
      green: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
      amber: 'border-amber-400/25 bg-amber-400/10 text-amber-300',
      red: 'border-rose-400/25 bg-rose-400/10 text-rose-300',
      sky: 'border-sky-400/25 bg-sky-400/10 text-sky-300',
      violet: 'border-violet-400/25 bg-violet-400/10 text-violet-300',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export function Badge({ className, tone, ...p }: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...p} />;
}
