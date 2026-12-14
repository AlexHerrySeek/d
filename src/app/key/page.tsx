import { notFound } from "next/navigation";
import { KeyPageClient } from "@/components/public/KeyPageClient";

export const dynamic = "force-dynamic";

export default async function KeyPage({ searchParams }: { searchParams: Promise<{ deviceId?: string }> }) {
  const params = await searchParams;
  const deviceId = params.deviceId;
  if (!deviceId) notFound();
  return <KeyPageClient deviceId={deviceId} />;
}
