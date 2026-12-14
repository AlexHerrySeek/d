import * as React from "react";
import * as RadixSelect from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

const Select = RadixSelect.Root;
const SelectGroup = RadixSelect.Group;
const SelectValue = RadixSelect.Value;
const SelectTrigger = React.forwardRef<React.ElementRef<typeof RadixSelect.Trigger>, React.ComponentPropsWithoutRef<typeof RadixSelect.Trigger>>(
  ({ className, children, ...props }, ref) => (
    <RadixSelect.Trigger ref={ref} className={cn("flex h-9 w-full items-center justify-between rounded-md border border-input bg-background/60 px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1", className)} {...props}>
      {children}
      <RadixSelect.Icon asChild>
        <ChevronDown className="h-4 w-4 opacity-50" />
      </RadixSelect.Icon>
    </RadixSelect.Trigger>
  ),
);
SelectTrigger.displayName = SelectTrigger.displayName || "SelectTrigger";
const SelectContent = React.forwardRef<React.ElementRef<typeof RadixSelect.Content>, React.ComponentPropsWithoutRef<typeof RadixSelect.Content>>(
  ({ className, children, position = "popper", ...props }, ref) => (
    <RadixSelect.Portal>
      <RadixSelect.Content ref={ref} position={position} className={cn("z-50 max-h-96 min-w-[8rem] overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out", className)} {...props}>
        <RadixSelect.Viewport className="p-1">{children}</RadixSelect.Viewport>
      </RadixSelect.Content>
    </RadixSelect.Portal>
  ),
);
SelectContent.displayName = SelectContent.displayName || "SelectContent";
const SelectLabel = React.forwardRef<React.ElementRef<typeof RadixSelect.Label>, React.ComponentPropsWithoutRef<typeof RadixSelect.Label>>(
  ({ className, ...props }, ref) => <RadixSelect.Label ref={ref} className={cn("px-2 py-1.5 text-xs font-medium text-muted-foreground", className)} {...props} />,
);
SelectLabel.displayName = SelectLabel.displayName || "SelectLabel";
const SelectItem = React.forwardRef<React.ElementRef<typeof RadixSelect.Item>, React.ComponentPropsWithoutRef<typeof RadixSelect.Item>>(
  ({ className, children, ...props }, ref) => (
    <RadixSelect.Item ref={ref} className={cn("relative flex w-full cursor-pointer select-none items-center rounded-sm py-1.5 pl-2 pr-8 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50", className)} {...props}>
      <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
        <RadixSelect.ItemIndicator><Check className="h-4 w-4" /></RadixSelect.ItemIndicator>
      </span>
      <RadixSelect.ItemText>{children}</RadixSelect.ItemText>
    </RadixSelect.Item>
  ),
);
SelectItem.displayName = SelectItem.displayName || "SelectItem";
const SelectSeparator = React.forwardRef<React.ElementRef<typeof RadixSelect.Separator>, React.ComponentPropsWithoutRef<typeof RadixSelect.Separator>>(
  ({ className, ...props }, ref) => <RadixSelect.Separator ref={ref} className={cn("-mx-1 my-1 h-px bg-muted", className)} {...props} />,
);
SelectSeparator.displayName = SelectSeparator.displayName || "SelectSeparator";

export { Select, SelectGroup, SelectValue, SelectTrigger, SelectContent, SelectLabel, SelectItem, SelectSeparator };
