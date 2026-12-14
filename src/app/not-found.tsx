import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/public/BrandMark";

export default function NotFound() {
  return <div className="flex min-h-screen flex-col items-center justify-center px-4"><BrandMark /><h1 className="mt-12 text-2xl font-semibold">Page not found</h1><p className="mt-2 text-sm text-muted-foreground">The requested route does not exist.</p><Button asChild className="mt-6"><Link href="/getkey">Return to GetKey</Link></Button></div>;
}
