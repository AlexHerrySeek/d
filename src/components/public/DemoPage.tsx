import Link from "next/link";
import { Smartphone, Fingerprint, KeyRound, ShieldCheck } from "lucide-react";
import { DemoGetKeyClient } from "@/components/public/DemoGetKeyClient";
import { SiteHeader } from "@/components/public/SiteHeader";
import { Button } from "@/components/ui/button";

type DemoPlatform = "android" | "ios";

const COPY: Record<DemoPlatform, { eyebrow: string; title: string; blurb: string }> = {
  android: {
    eyebrow: "Android demo",
    title: "See the Android flow running in your browser.",
    blurb:
      "This preview reproduces the Android SDK experience against the live REST API: register the device, read its key state, then open a checkpoint session.",
  },
  ios: {
    eyebrow: "iOS demo",
    title: "See the iOS flow running in your browser.",
    blurb:
      "The same contract the Swift SDK uses — device registration, server-side state lookup and checkpoint completion — rendered inside a phone frame.",
  },
};

export function DemoPage({ platform }: { platform: DemoPlatform }) {
  const copy = COPY[platform];
  return (
    <div className="relative min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid max-w-6xl gap-12 px-4 pb-24 pt-12 sm:px-6 lg:grid-cols-[0.9fr_1fr] lg:items-start lg:px-8">
        <div className="lg:sticky lg:top-24">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-primary">{copy.eyebrow}</p>
          <h1 className="mt-5 font-display text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">{copy.title}</h1>
          <p className="mt-5 max-w-md text-sm leading-7 text-muted-foreground">{copy.blurb}</p>

          <ol className="mt-10 space-y-5">
            {[
              { icon: Smartphone, title: "Platform handshake", body: "The demo detects Android or iOS from the page it runs in and registers with that platform label." },
              { icon: Fingerprint, title: "Synthetic HWID", body: "The browser generates a stable per-install identifier. It is not hardware attestation and is never presented as proof of a real device." },
              { icon: KeyRound, title: "Live API", body: "Status and checkpoint calls go to the real endpoints. Nothing is mocked and no key is hard-coded." },
              { icon: ShieldCheck, title: "Same contract", body: "The sequence mirrors the Kotlin and Swift SDKs, so a passing demo reflects the production client behaviour." },
            ].map((item) => (
              <li key={item.title} className="flex gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card/60 text-primary">
                  <item.icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-10 flex flex-wrap gap-2">
            <Button size="sm" asChild>
              <Link href={platform === "android" ? "/demo/ios" : "/demo/android"}>
                Open the {platform === "android" ? "iOS" : "Android"} demo
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/getkey">Use the full GetKey flow</Link>
            </Button>
          </div>
        </div>

        <div className="relative">
          <div className="absolute -inset-4 -z-10 rounded-[32px] bg-primary/8 blur-2xl" />
          <div className="mx-auto w-full max-w-[430px]">
            <DemoGetKeyClient platform={platform} />
          </div>
          <p className="mx-auto mt-6 max-w-[430px] text-center font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Live preview · results depend on the configured application
          </p>
        </div>
      </main>
    </div>
  );
}
