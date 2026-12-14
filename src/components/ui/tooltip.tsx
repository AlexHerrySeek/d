import * as React from "react";
import * as RadixTooltip from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";

const TooltipProvider = RadixTooltip.Provider;
const Tooltip = RadixTooltip.Root;
const TooltipTrigger = RadixTooltip.Trigger;
const TooltipContent = React.forwardRef<React.ElementRef<typeof RadixTooltip.Content>, React.ComponentPropsWithoutRef<typeof RadixTooltip.Content>>(
  ({ className, sideOffset = 4, ...props }, ref) => (
    <RadixTooltip.Portal>
      <RadixTooltip.Content ref={ref} sideOffset={sideOffset} className={cn("z-50 overflow-hidden rounded-md border bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-md", className)} {...props} />
    </RadixTooltip.Portal>
  ),
);
TooltipContent.displayName = TooltipContent.displayName || "TooltipContent";

export { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent };
