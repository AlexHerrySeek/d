import * as React from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const Sheet = RadixDialog.Root;
const SheetTrigger = RadixDialog.Trigger;
const SheetClose = RadixDialog.Close;
const SheetPortal = RadixDialog.Portal;

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof RadixDialog.Overlay>,
  React.ComponentPropsWithoutRef<typeof RadixDialog.Overlay>
>(({ className, ...props }, ref) => (
  <RadixDialog.Overlay ref={ref} className={cn("fixed inset-0 z-50 bg-black/60 backdrop-blur-sm", className)} {...props} />
));
SheetOverlay.displayName = SheetOverlay.displayName || "SheetOverlay";

type SheetContentProps = React.ComponentPropsWithoutRef<typeof RadixDialog.Content> & { side?: "right" | "left" };

const SheetContent = React.forwardRef<React.ElementRef<typeof RadixDialog.Content>, SheetContentProps>(
  ({ className, side = "right", children, ...props }, ref) => (
    <SheetPortal>
      <SheetOverlay />
      <RadixDialog.Content
        ref={ref}
        className={cn(
          "fixed z-50 flex flex-col gap-4 border bg-card p-6 shadow-xl transition-transform data-[state=open]:animate-in data-[state=closed]:animate-out",
          side === "right" ? "inset-y-0 right-0 h-full w-[420px] max-w-[90vw] animate-slide-in-right" : "inset-y-0 left-0 h-full w-[360px] animate-slide-in-left",
          className,
        )}
        {...props}
      >
        {children}
        <RadixDialog.Close className="absolute right-4 top-4 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </RadixDialog.Close>
      </RadixDialog.Content>
    </SheetPortal>
  ),
);
SheetContent.displayName = SheetContent.displayName || "SheetContent";

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetOverlay };
