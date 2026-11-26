import { NextRequest, NextResponse } from "next/server";
import { getClientIp, requireAuth } from "@/lib/server/auth";
import { hashSecret } from "@/lib/server/crypto";
import { db, toDeviceView } from "@/lib/server/store";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const existing = db.findDeviceByIdForOwner(id, auth.claims.sub);
  if (!existing) {
    return NextResponse.json(
      { error: "Device not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  try {
    const body = (await req.json()) as { enabled?: boolean; secret?: string | null };
    const enabled = Boolean(body.enabled);
    let nextHash: string | null = null;

    if (enabled) {
      const secret = (body.secret || "").trim();
      if (secret) {
        if (secret.length < 6) {
          return NextResponse.json(
            { error: "Unattended access secret must be at least 6 characters", code: "BAD_REQUEST" },
            { status: 400 }
          );
        }
        nextHash = hashSecret(secret);
      } else if (existing.unattended_secret_hash) {
        nextHash = existing.unattended_secret_hash;
      } else {
        return NextResponse.json(
          { error: "An unattended access secret (min 6 chars) is required", code: "BAD_REQUEST" },
          { status: 400 }
        );
      }
    }

    const updated = db.updateDeviceUnattended(id, auth.claims.sub, enabled, nextHash);
    if (!updated) {
      return NextResponse.json(
        { error: "Device not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    db.appendAudit({
      userId: auth.claims.sub,
      deviceId: id,
      action: "device.unattended_updated",
      metadata: { enabled, hostname: updated.name },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(toDeviceView(updated));
  } catch {
    return NextResponse.json(
      { error: "Invalid unattended policy payload", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
}
