import { notFound } from "next/navigation";
import { getCheckpointSessionByToken, getSessionCheckpoints } from "@/lib/services/checkpoints";
import { getApplicationForSession } from "@/lib/services/checkpoints";
import { CheckpointClient } from "@/components/public/CheckpointClient";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export default async function CheckpointPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const cookieStore = await cookies();
  const token = cookieStore.get("zume_checkpoint")?.value;
  if (!token) notFound();
  const session = await getCheckpointSessionByToken(token);
  if (!session || session.id !== sessionId) notFound();
  const application = await getApplicationForSession(session.app_id);
  const checkpoints = await getSessionCheckpoints(session);
  if (checkpoints.length === 0) notFound();
  return (
    <CheckpointClient
      sessionId={sessionId}
      deviceId={session.device_id}
      steps={checkpoints.map((checkpoint) => ({
        id: checkpoint.id,
        name: checkpoint.name,
        description: checkpoint.description,
        position: checkpoint.position,
        required: checkpoint.required,
        type: checkpoint.checkpoint_type,
        config: checkpoint.config ?? {},
      }))}
      status={session.status}
      expiresAt={session.expires_at}
    />
  );
}
