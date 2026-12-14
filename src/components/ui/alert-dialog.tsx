import * as React from "react";
import * as RadixAlertDialog from "@radix-ui/react-alert-dialog";
import { cn } from "@/lib/utils";

const AlertDialog = RadixAlertDialog.Root;
const AlertDialogTrigger = RadixAlertDialog.Trigger;
const AlertDialogPortal = RadixAlertDialog.Portal;
const AlertDialogCancel = RadixAlertDialog.Cancel;

const AlertDialogOverlay = React.forwardRef<React.ElementRef<typeof RadixAlertDialog.Overlay>, React.ComponentPropsWithoutRef<typeof RadixAlertDialog.Overlay>>(
  ({ className, ...props }, ref) => (
    <RadixAlertDialog.Overlay ref={ref} className={cn("fixed inset-0 z-50 bg-black/65 backdrop-blur-sm", className)} {...props} />
  ),
);
AlertDialogOverlay.displayName = AlertDialogOverlay.displayName || "AlertDialogOverlay";

const AlertDialogContent = React.forwardRef<React.ElementRef<typeof RadixAlertDialog.Content>, React.ComponentPropsWithoutRef<typeof RadixAlertDialog.Content>>(
  ({ className, children, ...props }, ref) => (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <RadixAlertDialog.Content ref={ref} className={cn("fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border bg-card p-6 shadow-glass", className)} {...props}>
        {children}
      </RadixAlertDialog.Content>
    </AlertDialogPortal>
  ),
);
AlertDialogContent.displayName = AlertDialogContent.displayName || "AlertDialogContent";

const AlertDialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col gap-1.5", className)} {...props} />
);
const AlertDialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />
);
const AlertDialogTitle = React.forwardRef<React.ElementRef<typeof RadixAlertDialog.Title>, React.ComponentPropsWithoutRef<typeof RadixAlertDialog.Title>>(
  ({ className, ...props }, ref) => <RadixAlertDialog.Title ref={ref} className={cn("text-lg font-semibold", className)} {...props} />,
);
AlertDialogTitle.displayName = AlertDialogTitle.displayName || "AlertDialogTitle";
const AlertDialogDescription = React.forwardRef<React.ElementRef<typeof RadixAlertDialog.Description>, React.ComponentPropsWithoutRef<typeof RadixAlertDialog.Description>>(
  ({ className, ...props }, ref) => <RadixAlertDialog.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />,
);
AlertDialogDescription.displayName = AlertDialogDescription.displayName || "AlertDialogDescription";

export { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogFooter, AlertDialogTitle, AlertDialogDescription, AlertDialogCancel };
