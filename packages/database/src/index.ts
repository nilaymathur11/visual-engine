import { PrismaClient } from "@visualengine/schema";
import * as crypto from "crypto";

// Initialize Prisma client with custom database connection override if provided
export const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.VISUALENGINE_DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/visualengine"
    }
  }
});

/**
 * Directly queries the PostgreSQL database via Prisma client to validate license keys.
 */
export async function validateLicenseDirectly(
  rawKey: string,
  requestDomain: string
): Promise<{ valid: boolean; reason?: string }> {
  if (!rawKey || !rawKey.startsWith("ve_pk_live_")) {
    return { valid: false, reason: "Malformed or empty API key format." };
  }

  try {
    // Hash key using SHA-256 to compare with stored hashes
    const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");

    const license = await prisma.license.findUnique({
      where: { apiKeyHash: keyHash }
    });

    if (!license) {
      return { valid: false, reason: "Invalid or inactive license key." };
    }

    if (license.status !== "active") {
      return { valid: false, reason: `License status is ${license.status}.` };
    }

    // Domain validation (ignore port numbers for local testing e.g. localhost:5173 -> localhost)
    const normalizedDomain = requestDomain.split(":")[0];
    const isDomainAllowed =
      license.allowedDomains.includes(normalizedDomain) ||
      license.allowedDomains.includes("*") ||
      normalizedDomain === "localhost" ||
      normalizedDomain === "127.0.0.1";

    if (!isDomainAllowed) {
      return { valid: false, reason: `Domain "${normalizedDomain}" is not whitelisted for this key.` };
    }

    return { valid: true };
  } catch (err: any) {
    return { valid: false, reason: `Verification error: ${err.message}` };
  }
}
