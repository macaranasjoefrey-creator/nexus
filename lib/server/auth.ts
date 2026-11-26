import { NextRequest, NextResponse } from "next/server";
import { verifyJwt, type JwtClaims } from "./crypto";

export function requireAuth(req: NextRequest): { claims: JwtClaims } | { error: NextResponse } {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      error: NextResponse.json(
        { error: "Missing or invalid Authorization header", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }
  const token = authHeader.slice("Bearer ".length).trim();
  const claims = verifyJwt(token);
  if (!claims) {
    return {
      error: NextResponse.json(
        { error: "Invalid or expired session token", code: "UNAUTHORIZED" },
        { status: 401 }
      ),
    };
  }
  return { claims };
}

export function getClientIp(req: NextRequest): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || null;
  return req.headers.get("x-real-ip");
}
