import { NextRequest, NextResponse } from "next/server";
import { getClientIp, requireAuth } from "@/lib/server/auth";
import { buildIceServers, verifySecret } from "@/lib/server/crypto";
import { db, toDeviceView } from "@/lib/server/store";

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      device_id?: string | null;
      device_code?: string | null;
      access_mode?: string;
      unattended_secret?: string | null;
    };

    const accessMode = body.access_mode;
    if (accessMode !== "attended" && accessMode !== "unattended") {
      return NextResponse.json(
        { error: "access_mode must be 'attended' or 'unattended'", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    const device = body.device_id
      ? db.findDeviceByIdForOwner(body.device_id, auth.claims.sub)
      : body.device_code
        ? db.findDeviceByCodeForOwner(body.device_code.trim(), auth.claims.sub)
        : undefined;

    if (!device) {
      return NextResponse.json(
        { error: "Target device not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    const view = toDeviceView(device);
    if (!view.online) {
      return NextResponse.json(
        { error: `${device.name} is currently offline`, code: "CONFLICT" },
        { status: 409 }
      );
    }

    let initialStatus: "pending" | "active" = "pending";
    if (accessMode === "unattended") {
      if (!device.unattended_enabled) {
        return NextResponse.json(
          { error: "Unattended access is disabled on this device", code: "FORBIDDEN" },
          { status: 403 }
        );
      }
      const secret = (body.unattended_secret || "").trim();
      if (!secret) {
        return NextResponse.json(
          { error: "Unattended access secret is required", code: "UNAUTHORIZED" },
          { status: 401 }
        );
      }
      if (!device.unattended_secret_hash || !verifySecret(secret, device.unattended_secret_hash)) {
        db.appendAudit({
          userId: auth.claims.sub,
          deviceId: device.id,
          action: "session.unattended_denied",
          metadata: { hostname: device.name },
          ipAddress: getClientIp(req),
        });
        return NextResponse.json(
          { error: "Invalid unattended access secret", code: "UNAUTHORIZED" },
          { status: 401 }
        );
      }
      initialStatus = "active";
    }

    const session = db.createSession({
      deviceId: device.id,
      controllerUserId: auth.claims.sub,
      accessMode,
      status: initialStatus,
    });

    db.appendAudit({
      userId: auth.claims.sub,
      deviceId: device.id,
      action: "session.created",
      metadata: {
        session_id: session.id,
        hostname: device.name,
        access_mode: accessMode,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(
      {
        session,
        device: view,
        ice_servers: buildIceServers(auth.claims.sub, 3600),
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Invalid session creation payload", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
}
