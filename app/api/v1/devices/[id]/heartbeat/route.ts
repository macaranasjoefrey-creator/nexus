import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { db, toDeviceView } from "@/lib/server/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const updated = db.heartbeatDevice(id, auth.claims.sub);
  if (!updated) {
    return NextResponse.json(
      { error: "Device not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  const pendingSessions = db.findPendingSessionsForDevice(id);
  return NextResponse.json({
    device: toDeviceView(updated),
    pending_sessions: pendingSessions,
  });
}
