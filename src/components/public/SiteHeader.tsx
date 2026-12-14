import Link from "next/link";
import { BrandMark } from "@/components/public/BrandMark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SiteHeader({ active }: { active?: "getkey" | "docs" | "console" }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/78 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="shrink-0">
          <BrandMark />
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          <NavLink href="/getkey" label="Get a key" active={active === "getkey"} />
          <NavLink href="/demo/android" label="Android demo" />
          <NavLink href="/demo/ios" label="iOS demo" />
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" asChild>
            <Link href="/login">Admin console</Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/getkey">Get a key</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

function NavLink({ href, label, active }: { href: string; label: string; active?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-full px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.14em] transition-colors",
        active ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
}
