import * as React from 'react';
import { cn } from '@/lib/utils';

export const Card = ({ className, ...p }: React.ComponentProps<'div'>) => (
  <div className={cn('rounded-xl border bg-card/70 text-card-foreground shadow-[0_1px_0_0_oklch(1_0_0/4%)_inset] backdrop-blur', className)} {...p} />
);
export const CardHeader = ({ className, ...p }: React.ComponentProps<'div'>) => <div className={cn('flex flex-col gap-1 p-5 pb-3', className)} {...p} />;
export const CardTitle = ({ className, ...p }: React.ComponentProps<'div'>) => <div className={cn('text-sm font-semibold tracking-tight', className)} {...p} />;
export const CardDescription = ({ className, ...p }: React.ComponentProps<'div'>) => <div className={cn('text-xs text-muted-foreground', className)} {...p} />;
export const CardContent = ({ className, ...p }: React.ComponentProps<'div'>) => <div className={cn('p-5 pt-0', className)} {...p} />;
