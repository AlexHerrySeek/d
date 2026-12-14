import * as React from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const Dialog = RadixDialog.Root;
const DialogTrigger = RadixDialog.Trigger;
const DialogPortal = RadixDialog.Portal;
const DialogClose = RadixDialog.Close;

const DialogOverlay = React.forwardRef<React.ElementRef<typeof RadixDialog.Overlay>, React.ComponentPropsWithoutRef<typeof RadixDialog.Overlay>>(
  ({ className, ...props }, ref) => (
    <RadixDialog.Overlay ref={ref} className={cn("fixed inset-0 z-50 bg-black/65 backdrop-blur-sm", className)} {...props} />
  ),
);
DialogOverlay.displayName = DialogOverlay.displayName || "DialogOverlay";

const DialogContent = React.forwardRef<React.ElementRef<typeof RadixDialog.Content>, React.ComponentPropsWithoutRef<typeof RadixDialog.Content>>(
  ({ className, children, ...props }, ref) => (
    <DialogPortal>
      <DialogOverlay />
      <RadixDialog.Content ref={ref} className={cn("fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border bg-card p-6 shadow-glass", className)} {...props}>
        {children}
        <RadixDialog.Close className="absolute right-4 top-4 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </RadixDialog.Close>
      </RadixDialog.Content>
    </DialogPortal>
  ),
);
DialogContent.displayName = DialogContent.displayName || "DialogContent";

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("mb-4 flex flex-col gap-1.5", className)} {...props} />
);
const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />
);
const DialogTitle = React.forwardRef<React.ElementRef<typeof RadixDialog.Title>, React.ComponentPropsWithoutRef<typeof RadixDialog.Title>>(
  ({ className, ...props }, ref) => <RadixDialog.Title ref={ref} className={cn("text-lg font-semibold", className)} {...props} />,
);
DialogTitle.displayName = DialogTitle.displayName || "DialogTitle";
const DialogDescription = React.forwardRef<React.ElementRef<typeof RadixDialog.Description>, React.ComponentPropsWithoutRef<typeof RadixDialog.Description>>(
  ({ className, ...props }, ref) => <RadixDialog.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />,
);
DialogDescription.displayName = DialogDescription.displayName || "DialogDescription";

export { Dialog, DialogTrigger, DialogClose, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription };
