import * as React from "react";
import * as RadixDropdown from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const DropdownMenu = RadixDropdown.Root;
const DropdownMenuTrigger = RadixDropdown.Trigger;
const DropdownMenuGroup = RadixDropdown.Group;
const DropdownMenuPortal = RadixDropdown.Portal;
const DropdownMenuSub = RadixDropdown.Sub;
const DropdownMenuRadioGroup = RadixDropdown.RadioGroup;

const DropdownMenuContent = React.forwardRef<React.ElementRef<typeof RadixDropdown.Content>, React.ComponentPropsWithoutRef<typeof RadixDropdown.Content>>(
  ({ className, sideOffset = 6, ...props }, ref) => (
    <DropdownMenuPortal>
      <RadixDropdown.Content ref={ref} sideOffset={sideOffset} className={cn("z-50 min-w-[12rem] overflow-hidden rounded-xl border bg-popover p-1.5 shadow-lg", className)} {...props} />
    </DropdownMenuPortal>
  ),
);
DropdownMenuContent.displayName = DropdownMenuContent.displayName || "DropdownMenuContent";

const DropdownMenuItem = React.forwardRef<React.ElementRef<typeof RadixDropdown.Item>, React.ComponentPropsWithoutRef<typeof RadixDropdown.Item>>(
  ({ className, ...props }, ref) => (
    <RadixDropdown.Item ref={ref} className={cn("relative flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50", className)} {...props} />
  ),
);
DropdownMenuItem.displayName = DropdownMenuItem.displayName || "DropdownMenuItem";

const DropdownMenuLabel = React.forwardRef<React.ElementRef<typeof RadixDropdown.Label>, React.ComponentPropsWithoutRef<typeof RadixDropdown.Label>>(
  ({ className, ...props }, ref) => <RadixDropdown.Label ref={ref} className={cn("px-2.5 py-1.5 text-xs font-medium text-muted-foreground", className)} {...props} />,
);
DropdownMenuLabel.displayName = DropdownMenuLabel.displayName || "DropdownMenuLabel";

const DropdownMenuSeparator = React.forwardRef<React.ElementRef<typeof RadixDropdown.Separator>, React.ComponentPropsWithoutRef<typeof RadixDropdown.Separator>>(
  ({ className, ...props }, ref) => <RadixDropdown.Separator ref={ref} className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />,
);
DropdownMenuSeparator.displayName = DropdownMenuSeparator.displayName || "DropdownMenuSeparator";

const DropdownMenuShortcut = ({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) => (
  <span className={cn("ml-auto text-xs tracking-widest text-muted-foreground", className)} {...props} />
);

export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuGroup, DropdownMenuPortal, DropdownMenuSub, DropdownMenuRadioGroup };
