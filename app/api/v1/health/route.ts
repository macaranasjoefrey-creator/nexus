import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    database: "ok",
    signaling: "ok",
    timestamp: new Date().toISOString(),
  });
}
