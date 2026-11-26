import { NextRequest, NextResponse } from "next/server";
import { mintJwt, verifySecret } from "@/lib/server/crypto";
import { getClientIp } from "@/lib/server/auth";
import { db, toPublicUser } from "@/lib/server/store";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";

    const user = db.findUserByEmail(email);
    if (!user || !verifySecret(password, user.password_hash)) {
      return NextResponse.json(
        { error: "Invalid email or password", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    const publicUser = toPublicUser(user);
    const token = mintJwt(publicUser);

    db.appendAudit({
      userId: user.id,
      deviceId: null,
      action: "user.login",
      metadata: { email: user.email },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ token, user: publicUser });
  } catch {
    return NextResponse.json(
      { error: "Invalid login payload", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
}
