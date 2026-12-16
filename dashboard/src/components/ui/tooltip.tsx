import * as React from 'react';
import * as T from '@radix-ui/react-tooltip';

export const TooltipProvider = T.Provider;
export function Tip({ content, children }: { content: React.ReactNode; children: React.ReactNode }) {
  return (
    <T.Root delayDuration={150}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content sideOffset={6} className="z-50 max-w-xs rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-lg">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
