import crypto from "crypto";
import type { IceServer, PublicUser } from "@/lib/types";

const DEV_JWT_FALLBACK = "nexusdesk-dev-jwt-secret-change-in-production-32b";
const DEV_TURN_FALLBACK = "nexusdesk-dev-turn-hmac-secret-change-in-prod-32b";

function getJwtSecret(): string {
  return process.env.JWT_SECRET || DEV_JWT_FALLBACK;
}

function getTurnSecret(): string {
  return process.env.TURN_SHARED_SECRET || DEV_TURN_FALLBACK;
}

export function hashSecret(plain: string): string {
  if (plain.length < 6) {
    throw new Error("Secret must be at least 6 characters");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifySecret(plain: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(plain, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export interface JwtClaims {
  sub: string;
  email: string;
  role: PublicUser["role"];
  iat: number;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64").toString("utf8");
}

export function mintJwt(user: PublicUser): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      iat: now,
      exp: now + 60 * 60 * 24,
    } satisfies JwtClaims)
  );
  const sig = crypto
    .createHmac("sha256", getJwtSecret())
    .update(`${header}.${payload}`)
    .digest();
  return `${header}.${payload}.${base64UrlEncode(sig)}`;
}

export function verifyJwt(token: string): JwtClaims | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const expectedSig = base64UrlEncode(
      crypto
        .createHmac("sha256", getJwtSecret())
        .update(`${header}.${payload}`)
        .digest()
    );
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const claims = JSON.parse(base64UrlDecode(payload)) as JwtClaims;
    if (!claims.exp || claims.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function buildIceServers(userId: string, ttlSeconds = 3600): IceServer[] {
  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  const username = `${expiry}:${userId}`;
  const credential = crypto
    .createHmac("sha1", getTurnSecret())
    .update(username)
    .digest("base64");

  const stunUrl = process.env.STUN_URL || "stun:stun.l.google.com:19302";
  const turnUrl = process.env.TURN_URL || "turn:localhost:3478?transport=udp";
  const turnsUrl = process.env.TURNS_URL;

  const turnUrls = [turnUrl];
  if (turnsUrl && turnsUrl.trim()) {
    turnUrls.push(turnsUrl.trim());
  }

  return [
    { urls: [stunUrl] },
    {
      urls: turnUrls,
      username,
      credential,
    },
  ];
}
