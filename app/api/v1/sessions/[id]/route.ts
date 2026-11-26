import { NextRequest, NextResponse } from "next/server";
import { getClientIp, requireAuth } from "@/lib/server/auth";
import { buildIceServers } from "@/lib/server/crypto";
import { db, toDeviceView } from "@/lib/server/store";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const session = db.findSessionById(id);
  if (!session || session.controller_user_id !== auth.claims.sub) {
    return NextResponse.json(
      { error: "Session not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  const device = db.findDeviceByIdForOwner(session.device_id, auth.claims.sub);
  if (!device) {
    return NextResponse.json(
      { error: "Device not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  return NextResponse.json({
    session,
    device: toDeviceView(device),
    ice_servers: buildIceServers(auth.claims.sub, 3600),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const session = db.findSessionById(id);
  if (!session || session.controller_user_id !== auth.claims.sub) {
    return NextResponse.json(
      { error: "Session not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  try {
    const body = (await req.json()) as {
      status?: "active" | "ended" | "rejected" | "failed";
      transport_type?: string;
    };
    const updated = db.updateSession(id, {
      status: body.status,
      transport_type: body.transport_type,
      ended_at:
        body.status === "ended" || body.status === "rejected" || body.status === "failed"
          ? new Date().toISOString()
          : undefined,
    });

    if (body.status === "ended" || body.status === "rejected") {
      db.appendAudit({
        userId: auth.claims.sub,
        deviceId: session.device_id,
        action: body.status === "ended" ? "session.ended" : "session.rejected",
        metadata: {
          session_id: id,
          transport: body.transport_type || session.transport_type || "local-loopback",
        },
        ipAddress: getClientIp(req),
      });
    }

    return NextResponse.json(updated);
  } catch {
    return NextResponse.json(
      { error: "Invalid session update payload", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
}
