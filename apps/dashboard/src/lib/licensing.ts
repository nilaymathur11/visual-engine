import { getPrisma } from "@visualengine/database";
import * as crypto from "crypto";

export interface GeneratedKeyPayload {
  rawKey: string;      // Shown ONCE to the user on the dashboard
  keyPrefix: string;   // Saved for display (e.g. ve_pk_live_xxxx...f2b5)
  apiKeyHash: string;  // SHA-256 hashed value stored in the database
}

/**
 * Generates a cryptographically secure random API key, its display prefix, and its SHA-256 hash.
 */
export function generateLicenseKey(): GeneratedKeyPayload {
  const randomBytes = crypto.randomBytes(32).toString("hex");
  const rawKey = `ve_pk_live_${randomBytes}`;
  const last4 = rawKey.slice(-4);
  const keyPrefix = `ve_pk_live_xxxx...${last4}`;
  const apiKeyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
  
  return {
    rawKey,
    keyPrefix,
    apiKeyHash
  };
}

/**
 * Registers a new client profile.
 */
export async function registerClientProfile(companyName: string) {
  const prisma = await getPrisma();
  return await prisma.profile.create({
    data: {
      companyName
    }
  });
}

/**
 * Retrieves all registered client profiles with their license metadata.
 */
export async function getClientProfiles() {
  const prisma = await getPrisma();
  return await prisma.profile.findMany({
    include: {
      licenses: true
    },
    orderBy: {
      createdAt: "desc"
    }
  });
}

/**
 * Creates and registers a new license key under a client profile.
 * Returns the raw key for one-time display.
 */
export async function createClientLicense(
  profileId: string,
  keyName: string,
  allowedDomains: string[]
): Promise<{ success: boolean; rawKey?: string; error?: string }> {
  try {
    const prisma = await getPrisma();
    const { rawKey, keyPrefix, apiKeyHash } = generateLicenseKey();
    
    await prisma.license.create({
      data: {
        profileId,
        name: keyName,
        keyPrefix,
        apiKeyHash,
        allowedDomains,
        status: "active"
      }
    });
    
    return {
      success: true,
      rawKey
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
