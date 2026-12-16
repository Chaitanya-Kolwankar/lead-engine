import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Sheet = Dialog.Root;
export const SheetTitle = ({ className, ...p }: React.ComponentProps<typeof Dialog.Title>) => <Dialog.Title className={cn('text-lg font-semibold', className)} {...p} />;
export const SheetDescription = ({ className, ...p }: React.ComponentProps<typeof Dialog.Description>) => <Dialog.Description className={cn('text-sm text-muted-foreground', className)} {...p} />;
export function SheetContent({ className, children, ...p }: React.ComponentProps<typeof Dialog.Content>) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in" />
      <Dialog.Content className={cn('fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col border-l bg-background/95 shadow-2xl backdrop-blur-xl outline-none', className)} {...p}>
        {children}
        <Dialog.Close className="absolute right-4 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer" aria-label="Close">
          <X className="size-4" />
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
