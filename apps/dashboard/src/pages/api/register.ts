import type { NextApiRequest, NextApiResponse } from "next";
import { registerClientProfile, createClientLicense } from "../../lib/licensing";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { companyName, keyName = "Default Key", allowedDomains = ["*"] } = req.body;

  if (!companyName || typeof companyName !== "string" || !companyName.trim()) {
    return res.status(400).json({ error: "Company name is required." });
  }

  try {
    const profile = await registerClientProfile(companyName.trim());
    const result = await createClientLicense(
      profile.id,
      keyName,
      allowedDomains
    );

    if (result.success) {
      return res.status(200).json({
        success: true,
        companyName: profile.companyName,
        rawKey: result.rawKey
      });
    } else {
      return res.status(500).json({ error: result.error || "Failed to generate license key." });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "An unexpected error occurred." });
  }
}
