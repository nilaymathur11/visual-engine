/**
 * Seeds a local VisualEngine profile and license.
 *
 * Usage:
 *   pnpm db:setup          (push schema, then seed)
 *   pnpm --filter @visualengine/schema db:seed
 */
const crypto = require("crypto");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const RAW_KEY = process.env.VISUALENGINE_SEED_KEY || "ve_pk_live_local_development_key";
const COMPANY = "VisualEngine Local Development";

async function main() {
  const apiKeyHash = crypto.createHash("sha256").update(RAW_KEY).digest("hex");
  const keyPrefix = `ve_pk_live_xxxx...${RAW_KEY.slice(-4)}`;

  let profile = await prisma.profile.findFirst({ where: { companyName: COMPANY } });
  if (!profile) {
    profile = await prisma.profile.create({ data: { companyName: COMPANY } });
  }

  await prisma.license.upsert({
    where: { apiKeyHash },
    // Localhost only. A "*" domain would let this key run on any site.
    update: { status: "active", allowedDomains: ["localhost", "127.0.0.1"] },
    create: {
      profileId: profile.id,
      name: "Local Development Key",
      keyPrefix,
      apiKeyHash,
      status: "active",
      allowedDomains: ["localhost", "127.0.0.1"]
    }
  });

  console.log("[Seed] Profile:", profile.id);
  console.log("[Seed] License key:", RAW_KEY);
  console.log("[Seed] Put this key in VISUALENGINE_SECRET_KEY, then open:");
  console.log("[Seed]   http://localhost:5173/?ve_edit=true&ve_secret=" + RAW_KEY);
}

main()
  .catch((err) => {
    console.error("[Seed] Failed:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
