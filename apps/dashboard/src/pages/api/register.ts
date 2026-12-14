import type { NextApiRequest, NextApiResponse } from "next";
import * as crypto from "crypto";
import { registerClientProfile, createClientLicense } from "../../lib/licensing";

/** Compares two strings without leaking their length through timing. */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const ALLOWED_DOMAINS = /^[a-z0-9.-]+$/i;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // Creating a licence key is an admin action. Without this check, anyone who
  // finds the URL can mint keys for free.
  const adminSecret = process.env.VISUALENGINE_ADMIN_SECRET;
  if (!adminSecret) {
    return res
      .status(503)
      .json({ error: "Registration is disabled. Set VISUALENGINE_ADMIN_SECRET first." });
  }
  const provided = String(req.headers["x-ve-admin-secret"] || "");
  if (!provided || !safeEqual(provided, adminSecret)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { companyName, keyName = "Default Key", allowedDomains = [] } = req.body || {};

  if (!companyName || typeof companyName !== "string" || !companyName.trim()) {
    return res.status(400).json({ error: "Company name is required." });
  }
  if (companyName.length > 200) {
    return res.status(400).json({ error: "Company name is too long." });
  }
  if (typeof keyName !== "string" || keyName.length > 100) {
    return res.status(400).json({ error: "Key name must be a short string." });
  }

  // Domains are optional. Each one must look like a host name.
  if (!Array.isArray(allowedDomains)) {
    return res.status(400).json({ error: "allowedDomains must be an array." });
  }
  const domains = allowedDomains.filter(
    (domain: unknown) => typeof domain === "string" && ALLOWED_DOMAINS.test(domain)
  );
  if (domains.length !== allowedDomains.length) {
    return res.status(400).json({ error: "Each allowed domain must be a plain host name." });
  }

  try {
    const profile = await registerClientProfile(companyName.trim());
    const result = await createClientLicense(profile.id, keyName, domains);

    if (result.success) {
      return res.status(200).json({
        success: true,
        companyName: profile.companyName,
        rawKey: result.rawKey
      });
    }
    return res.status(500).json({ error: result.error || "Failed to generate license key." });
  } catch (err: any) {
    // The database message can name tables and columns, so it stays in the log.
    console.error("[register] Failed:", err?.message || err);
    return res.status(500).json({ error: "An unexpected error occurred." });
  }
}
