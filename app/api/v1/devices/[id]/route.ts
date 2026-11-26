import { NextRequest, NextResponse } from "next/server";
import { getClientIp, requireAuth } from "@/lib/server/auth";
import { db } from "@/lib/server/store";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const deleted = db.deleteDevice(id, auth.claims.sub);
  if (!deleted) {
    return NextResponse.json(
      { error: "Device not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  db.appendAudit({
    userId: auth.claims.sub,
    deviceId: null,
    action: "device.deleted",
    metadata: { device_id: id },
    ipAddress: getClientIp(req),
  });

  return new NextResponse(null, { status: 204 });
}
