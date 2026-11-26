import { NextRequest, NextResponse } from "next/server";
import { getClientIp, requireAuth } from "@/lib/server/auth";
import { db, toDeviceView } from "@/lib/server/store";
import type { Device } from "@/lib/types";

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      name?: string;
      os_platform?: string;
      architecture?: string;
      agent_version?: string;
    };

    const name = (body.name || "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Device hostname is required", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    const os = (body.os_platform || "linux").toLowerCase();
    if (!["windows", "macos", "linux", "other"].includes(os)) {
      return NextResponse.json(
        { error: "Invalid operating system platform", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    const device = db.createDevice({
      ownerId: auth.claims.sub,
      name,
      osPlatform: os as Device["os_platform"],
      architecture: body.architecture?.trim() || (os === "macos" ? "arm64" : "x86_64"),
      agentVersion: body.agent_version?.trim() || "0.4.2",
    });

    db.appendAudit({
      userId: auth.claims.sub,
      deviceId: device.id,
      action: "device.registered",
      metadata: { name: device.name, device_code: device.device_code, os_platform: device.os_platform },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(toDeviceView(device), { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Invalid device registration payload", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
}
