import * as crypto from "crypto";

type PrismaLicenceClient = {
  license: {
    findUnique(args: { where: { apiKeyHash: string } }): Promise<{
      status: string;
      allowedDomains: string[];
    } | null>;
  };
};

let cachedClient: PrismaLicenceClient | null = null;

/**
 * Loads the Prisma client only when a licence check needs it.
 * The import stays inside a try/catch, so a project that installs the package
 * without a database never crashes on startup.
 */
async function getPrismaClient(): Promise<PrismaLicenceClient> {
  if (cachedClient) return cachedClient;
  const prismaPkg = "@prisma/client";
  const mod: any = await import(/* webpackIgnore: true */ prismaPkg);
  cachedClient = new mod.PrismaClient({
    datasources: {
      db: {
        url:
          process.env.VISUALENGINE_DATABASE_URL ||
          "postgresql://postgres:postgres@localhost:5432/visualengine"
      }
    }
  }) as PrismaLicenceClient;
  return cachedClient;
}

/**
 * Returns the shared Prisma client. The first call starts the connection.
 * Other packages (the licence dashboard) use this instead of a client made at
 * import time, so a project without a database never fails on startup.
 */
export async function getPrisma(): Promise<any> {
  return getPrismaClient();
}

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
    const prisma = await getPrismaClient();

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
    const normalizedDomain = requestDomain.split(":")[0].toLowerCase();
    // A "*" domain means "any site on the internet". It stays off unless the
    // operator asks for it, so a leaked development key cannot run anywhere.
    const allowWildcard = process.env.VISUALENGINE_ALLOW_WILDCARD_DOMAIN === "true";
    const isLocalDomain =
      normalizedDomain === "localhost" ||
      normalizedDomain === "127.0.0.1" ||
      normalizedDomain === "::1";
    const isDomainAllowed =
      license.allowedDomains
        .map((domain: string) => domain.toLowerCase())
        .includes(normalizedDomain) ||
      (allowWildcard && license.allowedDomains.includes("*")) ||
      isLocalDomain;

    if (!isDomainAllowed) {
      return {
        valid: false,
        reason: `Domain "${normalizedDomain}" is not whitelisted for this key.`
      };
    }

    return { valid: true };
  } catch (err: any) {
    return { valid: false, reason: `Verification error: ${err.message}` };
  }
}
