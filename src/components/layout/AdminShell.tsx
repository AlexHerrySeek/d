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
  Radio,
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
  { href: "/admin", label: "Overview", icon: BarChart3, badge: null },
  { href: "/admin/keys", label: "Keys", icon: KeyRound, badge: null },
  { href: "/admin/devices", label: "Devices", icon: Cpu, badge: null },
  { href: "/admin/apps", label: "Applications", icon: Layers3, badge: null },
  { href: "/admin/checkpoints", label: "Checkpoints", icon: FileCheck2, badge: null },
  { href: "/admin/api", label: "API & Webhooks", icon: Network, badge: null },
  { href: "/admin/logs", label: "Activity Logs", icon: FileText, badge: null },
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

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 border-b px-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-cyan-400 shadow-lg shadow-violet-500/20">
          <ShieldCheck className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">ZUME</p>
          <p className="truncate text-[11px] text-muted-foreground">HWID Key System</p>
        </div>
        <Button variant="ghost" size="icon" className="ml-auto" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle sidebar">
          <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
        </Button>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        <p className="px-3 pb-2 pt-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Workspace</p>
        {navItems.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors", active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground")}>
              <item.icon className="h-4 w-4 shrink-0" />
              <span className={cn("truncate", collapsed && "sr-only")}>{item.label}</span>
              {item.badge ? <span className="ml-auto rounded-full bg-primary/20 px-2 py-0.5 text-[10px] text-primary">{item.badge}</span> : null}
            </Link>
          );
        })}
      </nav>
      <Separator />
      <div className="p-3">
        <div className="rounded-xl border bg-sidebar-accent/40 p-3">
          <div className="flex items-center gap-2">
            {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-8 w-8 rounded-full" /> : <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/20 text-xs font-semibold text-primary">{user.email?.slice(0, 1).toUpperCase()}</div>}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{user.full_name || user.email?.split("@")[0]}</p>
              <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={handleSignOut} aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <div className="flex">
        <aside className={cn("hidden border-r lg:flex lg:flex-col", collapsed ? "w-20" : "w-64")}>
          {sidebarContent}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur lg:px-6">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="lg:hidden"><X className="h-4 w-4" /></Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[300px] bg-sidebar p-0 text-sidebar-foreground">
                <div className="flex h-16 items-center justify-between border-b px-4">
                  <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /><span className="font-semibold">ZUME</span></div>
                  <SheetClose asChild><Button variant="ghost" size="icon"><X className="h-4 w-4" /></Button></SheetClose>
                </div>
                <nav className="flex-1 space-y-1 p-3">{navItems.map((item) => <SheetClose key={item.href} asChild><Link href={item.href} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm"><item.icon className="h-4 w-4" />{item.label}</Link></SheetClose>)}</nav>
              </SheetContent>
            </Sheet>
            <div className="flex-1">
              <p className="truncate text-sm font-medium">Dashboard</p>
              <p className="hidden truncate text-xs text-muted-foreground md:block">Device-bound key operations</p>
            </div>
            <div className="hidden items-center gap-2 rounded-full border bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300 md:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> API healthy
            </div>
          </header>
          <main className="flex-1 p-4 lg:p-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
