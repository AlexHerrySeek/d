"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  ChevronLeft,
  Cpu,
  FileCheck2,
  FileText,
  KeyRound,
  Layers3,
  LogOut,
  Network,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/admin", label: "Overview", icon: BarChart3 },
  { href: "/admin/keys", label: "Keys", icon: KeyRound },
  { href: "/admin/devices", label: "Devices", icon: Cpu },
  { href: "/admin/apps", label: "Applications", icon: Layers3 },
  { href: "/admin/checkpoints", label: "Checkpoints", icon: FileCheck2 },
  { href: "/admin/api", label: "API & Webhooks", icon: Network },
  { href: "/admin/logs", label: "Activity logs", icon: FileText },
];

const pageTitles: Array<[string, { title: string; subtitle: string }]> = [
  ["/admin/keys", { title: "Keys", subtitle: "Issued licences and their lifecycle" }],
  ["/admin/devices", { title: "Devices", subtitle: "HWID-bound registrations and blocks" }],
  ["/admin/apps", { title: "Applications", subtitle: "Tenant configuration and policies" }],
  ["/admin/checkpoints", { title: "Checkpoints", subtitle: "Issuance gates per application" }],
  ["/admin/api", { title: "API & Webhooks", subtitle: "Machine clients and outbound events" }],
  ["/admin/logs", { title: "Activity logs", subtitle: "Privileged operations and authentication" }],
];

export function AdminShell({ user, children }: { user: { email: string; full_name?: string | null; avatar_url?: string | null }; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  async function handleSignOut() {
    const supabase = getBrowserSupabase();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const current = pageTitles.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? { title: "Overview", subtitle: "Platform health and activity" };

  const navItemsMarkup = navItems.map((item, index) => {
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex items-center gap-3 rounded-lg py-2 pr-3 pl-4 text-sm transition-colors",
          active ? "bg-primary/[0.09] text-primary" : "text-sidebar-foreground/72 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
        )}
      >
        <span className={cn("absolute left-0 top-1/2 h-4 w-px -translate-y-1/2 rounded-full bg-transparent transition-colors", active && "bg-primary")} />
        <item.icon className="h-4 w-4 shrink-0" />
        <span className={cn("truncate", collapsed && "sr-only")}>{item.label}</span>
        <span className="ml-auto hidden font-mono text-[9px] tabular-nums text-muted-foreground/50 sm:block">{String(index + 1).padStart(2, "0")}</span>
      </Link>
    );
  });

  const sidebarBody = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 border-b border-sidebar-border/70 px-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-[11px] border border-primary/35 bg-primary/10 text-primary">
          <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-sm tracking-[0.02em]">ZUME</p>
          <p className="truncate font-mono text-[9px] uppercase tracking-[0.24em] text-muted-foreground">HWID key system</p>
        </div>
        <Button variant="ghost" size="icon" className="ml-auto" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle sidebar">
          <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
        </Button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        <p className="px-3 pb-2 pt-3 font-mono text-[9px] uppercase tracking-[0.28em] text-muted-foreground/70">Workspace</p>
        {navItemsMarkup}
      </nav>
      <Separator />
      <div className="p-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-sidebar-accent/40 p-3">
          {user.avatar_url ? (
            <img src={user.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-semibold text-primary">
              {(user.full_name || user.email || "Z").slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{user.full_name || user.email?.split("@")[0] || "Administrator"}</p>
            <p className="truncate font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">{user.email}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={handleSignOut} aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <div className="flex">
        <aside className={cn("hidden border-r border-border/70 lg:flex lg:flex-col", collapsed ? "w-20" : "w-64")}>
          {sidebarBody}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/70 bg-background/82 px-4 backdrop-blur lg:px-6">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="lg:hidden" aria-label="Open navigation">
                  <X className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[300px] border-border/70 bg-sidebar p-0 text-sidebar-foreground">
                <div className="flex h-16 items-center gap-2.5 border-b border-border/70 px-4">
                  <div className="flex h-9 w-9 items-center justify-center rounded-[11px] border border-primary/35 bg-primary/10 text-primary">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <p className="font-display text-sm">ZUME</p>
                </div>
                <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                  {navItems.map((item) => (
                    <SheetClose key={item.href} asChild>
                      <Link href={item.href} className="flex items-center gap-3 rounded-lg px-4 py-2 text-sm">
                        <item.icon className="h-4 w-4" />
                        {item.label}
                      </Link>
                    </SheetClose>
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[9px] uppercase tracking-[0.26em] text-primary">{current.title}</p>
              <p className="hidden truncate text-sm font-medium md:block">{current.subtitle}</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/[0.08] px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-emerald-300 md:flex">
                <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-400" /> API healthy
              </span>
              <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
                <ShieldCheck className="h-4 w-4" />
              </Button>
            </div>
          </header>
          <main className="flex-1 p-4 lg:p-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
