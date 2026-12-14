import * as React from "react";
import * as RadixTabs from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

const Tabs = RadixTabs.Root;
const TabsList = React.forwardRef<React.ElementRef<typeof RadixTabs.List>, React.ComponentPropsWithoutRef<typeof RadixTabs.List>>(
  ({ className, ...props }, ref) => (
    <RadixTabs.List ref={ref} className={cn("inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground", className)} {...props} />
  ),
);
TabsList.displayName = TabsList.displayName || "TabsList";
const TabsTrigger = React.forwardRef<React.ElementRef<typeof RadixTabs.Trigger>, React.ComponentPropsWithoutRef<typeof RadixTabs.Trigger>>(
  ({ className, ...props }, ref) => (
    <RadixTabs.Trigger ref={ref} className={cn("inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-all data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} {...props} />
  ),
);
TabsTrigger.displayName = TabsTrigger.displayName || "TabsTrigger";
const TabsContent = React.forwardRef<React.ElementRef<typeof RadixTabs.Content>, React.ComponentPropsWithoutRef<typeof RadixTabs.Content>>(
  ({ className, ...props }, ref) => <RadixTabs.Content ref={ref} className={cn("mt-2 focus-visible:outline-none", className)} {...props} />,
);
TabsContent.displayName = TabsContent.displayName || "TabsContent";

export { Tabs, TabsList, TabsTrigger, TabsContent };
