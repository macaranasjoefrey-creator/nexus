import { NextRequest, NextResponse } from "next/server";
import { hashSecret, mintJwt } from "@/lib/server/crypto";
import { getClientIp } from "@/lib/server/auth";
import { db, toPublicUser } from "@/lib/server/store";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      email?: string;
      display_name?: string;
      password?: string;
    };
    const email = (body.email || "").trim().toLowerCase();
    const displayName = (body.display_name || "").trim();
    const password = body.password || "";

    if (!email.includes("@") || !displayName) {
      return NextResponse.json(
        { error: "Valid email and display name are required", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    if (db.findUserByEmail(email)) {
      return NextResponse.json(
        { error: "Email is already registered", code: "CONFLICT" },
        { status: 409 }
      );
    }

    const passwordHash = hashSecret(password);
    const created = db.createUser(email, displayName, passwordHash);
    const publicUser = toPublicUser(created);
    const token = mintJwt(publicUser);

    db.appendAudit({
      userId: created.id,
      deviceId: null,
      action: "user.registered",
      metadata: { email: created.email },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ token, user: publicUser }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
}
