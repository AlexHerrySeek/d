"use client";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="flex min-h-screen flex-col items-center justify-center px-4"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-red-400"><AlertTriangle className="h-6 w-6" /></div><h1 className="mt-6 text-2xl font-semibold">Something went wrong</h1><p className="mt-2 max-w-md text-center text-sm text-muted-foreground">The page could not be rendered. Try again or return to the dashboard.</p><Button className="mt-6" onClick={reset}>Try again</Button></div>;
}
