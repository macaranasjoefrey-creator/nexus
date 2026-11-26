import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { buildIceServers } from "@/lib/server/crypto";

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  return NextResponse.json(buildIceServers(auth.claims.sub, 3600));
}
