import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';

export const Tabs = TabsPrimitive.Root;
export const TabsList = ({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.List>) => (
  <TabsPrimitive.List className={cn('inline-flex items-center gap-1 rounded-xl border bg-card/60 p-1 backdrop-blur', className)} {...p} />
);
export const TabsTrigger = ({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.Trigger>) => (
  <TabsPrimitive.Trigger
    className={cn('inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-all cursor-pointer hover:text-foreground',
      'data-[state=active]:bg-white/[0.07] data-[state=active]:text-foreground data-[state=active]:shadow-[0_0_0_1px_oklch(1_0_0/8%)] [&_svg]:size-4', className)}
    {...p} />
);
export const TabsContent = ({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.Content>) => (
  <TabsPrimitive.Content className={cn('mt-6 outline-none', className)} {...p} />
);
