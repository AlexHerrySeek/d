"use client";
import { Button } from "@/components/ui/button";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html><body><div className="flex min-h-screen flex-col items-center justify-center px-4"><h1 className="text-2xl font-semibold">Application error</h1><p className="mt-2 text-sm text-muted-foreground">A critical error occurred. Please reload the application.</p><Button className="mt-6" onClick={reset}>Reload</Button></div></body></html>;
}
