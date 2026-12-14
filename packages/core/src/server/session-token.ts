import * as crypto from "crypto";

export interface SessionPayload {
  tenantId: string;
  role: string;
  exp: number;
}

function base64UrlEncode(value: string): string {
  return Buffer.from(value, "utf-8").toString("base64url");
}

function base64UrlDecode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf-8");
}

function sign(input: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(input).digest("base64url");
}

export function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Creates a short-lived signed session token.
 * The client sends it instead of the raw license key on every call.
 */
export function createSessionToken(
  payload: Omit<SessionPayload, "exp">,
  secret: string,
  ttlSeconds: number
): string {
  const body: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  };
  const encoded = base64UrlEncode(JSON.stringify(body));
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifySessionToken(token: string, secret: string, nowMs = Date.now()) {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return { valid: false as const, reason: "Malformed token" };
  }
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return { valid: false as const, reason: "Malformed token" };

  const expected = sign(encoded, secret);
  if (!timingSafeEqual(signature, expected)) {
    return { valid: false as const, reason: "Invalid token signature" };
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encoded)) as SessionPayload;
    if (!payload || typeof payload.exp !== "number") {
      return { valid: false as const, reason: "Invalid token payload" };
    }
    if (payload.exp * 1000 < nowMs) {
      return { valid: false as const, reason: "Token expired" };
    }
    return { valid: true as const, payload };
  } catch {
    return { valid: false as const, reason: "Invalid token payload" };
  }
}

/**
 * Reads a bearer token from the request headers.
 */
export function readSessionToken(headers: Record<string, unknown>): string | null {
  const header = (headers["x-ve-token"] || headers["authorization"]) as string | undefined;
  if (!header) return null;
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  return header.trim();
}
