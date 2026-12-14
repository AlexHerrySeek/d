import { createRouteHandler, json } from "@/lib/api/route";

export const dynamic = "force-dynamic";

const handler = createRouteHandler(async () => {
  return json({
    status: "ok",
    service: "zume-hwid-key-system",
    version: "1.0.0",
    time: new Date().toISOString(),
  });
});

export { handler as GET };
export const runtime = "nodejs";
