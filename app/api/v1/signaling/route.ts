import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { db } from "@/lib/server/store";
import type { SignalMessageType } from "@/lib/types";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("session_id") || "";
  const afterId = Number(searchParams.get("after_id") || "0");
  const role = searchParams.get("role") === "host" ? "host" : "controller";

  const session = db.findSessionById(sessionId);
  if (!session || session.controller_user_id !== auth.claims.sub) {
    return NextResponse.json(
      { error: "Session not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  const messages = db.pollSignals(sessionId, afterId, role);
  return NextResponse.json({ session, messages });
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      session_id?: string;
      sender?: "host" | "controller";
      type?: SignalMessageType;
      payload?: Record<string, unknown>;
    };

    const sessionId = body.session_id || "";
    const session = db.findSessionById(sessionId);
    if (!session || session.controller_user_id !== auth.claims.sub) {
      return NextResponse.json(
        { error: "Session not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    if (!body.sender || !body.type) {
      return NextResponse.json(
        { error: "sender and type are required", code: "BAD_REQUEST" },
        { status: 400 }
      );
    }

    if (body.type === "session_response") {
      const accepted = Boolean(body.payload?.accepted);
      db.updateSession(sessionId, {
        status: accepted ? "active" : "rejected",
        ended_at: accepted ? null : new Date().toISOString(),
      });
    } else if (body.type === "hangup") {
      db.updateSession(sessionId, {
        status: "ended",
        ended_at: new Date().toISOString(),
      });
    }

    const msg = db.pushSignal({
      sessionId,
      sender: body.sender,
      type: body.type,
      payload: body.payload ?? {},
    });

    return NextResponse.json(msg, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Invalid signaling payload", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
}
