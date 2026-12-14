import React, { useState } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import { getClientProfiles } from "../lib/licensing";

interface ClientPageProps {
  clients: Array<{
    id: string;
    companyName: string;
    createdAt: string;
    licenses: Array<{
      id: string;
      name: string;
      keyPrefix: string;
      status: string;
      allowedDomains: string[];
    }>;
  }>;
}

export default function ClientsPage({ clients }: ClientPageProps) {
  const router = useRouter();
  const [companyName, setCompanyName] = useState("");
  const [keyName, setKeyName] = useState("Development Key");
  const [allowedDomainsStr, setAllowedDomainsStr] = useState("*");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [showKeyData, setShowKeyData] = useState<{ companyName: string; rawKey: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) return;

    setIsSubmitting(true);
    setErrorMsg("");

    try {
      const domains = allowedDomainsStr.split(",").map(d => d.trim()).filter(Boolean);
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName,
          keyName,
          allowedDomains: domains
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to register client.");
      }

      setShowKeyData({
        companyName: data.companyName,
        rawKey: data.rawKey
      });
      setCompanyName("");
      setKeyName("Development Key");
      setAllowedDomainsStr("*");
      router.replace(router.asPath); // Refresh server data
    } catch (err: any) {
      setErrorMsg(err.message || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = () => {
    if (!showKeyData) return;
    navigator.clipboard.writeText(showKeyData.rawKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{ padding: "40px", fontFamily: "system-ui, -apple-system, sans-serif", backgroundColor: "#0f172a", color: "#f8fafc", minHeight: "100vh" }}>
      <Head>
        <title>VisualEngine Registry — Admin Dashboard</title>
      </Head>
      <header style={{ marginBottom: "40px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <img src="/favicon.svg" alt="VisualEngine" width={36} height={36} />
            <h1 style={{ fontSize: "32px", fontWeight: "800", margin: 0, color: "#f8fafc" }}>
              VisualEngine Registry
            </h1>
          </div>
          <p style={{ color: "#64748b", marginTop: "6px" }}>Admin portal to manage clients, licenses, and domain whitelists.</p>
        </div>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 350px", gap: "30px" }}>
        {/* Left Side: Clients Registry List */}
        <div>
          <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "20px", color: "#cbd5e1" }}>Registered Clients ({clients.length})</h2>
          <div style={{ display: "grid", gap: "20px" }}>
            {clients.length === 0 ? (
              <div style={{ border: "1px dashed #334155", padding: "40px", borderRadius: "12px", textAlign: "center", color: "#64748b" }}>
                No clients registered yet. Use the registration panel to add one.
              </div>
            ) : (
              clients.map((client) => (
                <div key={client.id} style={{ border: "1px solid #1e293b", padding: "24px", borderRadius: "12px", backgroundColor: "#1e293b", boxShadow: "0 4px 6px -1px rgba(0,0,0,0.1)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
                    <div>
                      <h3 style={{ fontSize: "20px", fontWeight: "600", color: "#f1f5f9" }}>{client.companyName}</h3>
                      <p style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>Client ID: {client.id}</p>
                    </div>
                    <span style={{ fontSize: "12px", color: "#475569", backgroundColor: "#0f172a", padding: "4px 10px", borderRadius: "6px" }}>
                      Joined {new Date(client.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  <div style={{ marginTop: "20px" }}>
                    <h4 style={{ fontSize: "14px", fontWeight: "600", marginBottom: "10px", color: "#38bdf8", textTransform: "uppercase", letterSpacing: "0.05em" }}>Active Licenses</h4>
                    {client.licenses.length === 0 ? (
                      <p style={{ color: "#475569", fontSize: "14px" }}>No active licenses.</p>
                    ) : (
                      <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px", textAlign: "left" }}>
                          <thead>
                            <tr style={{ borderBottom: "1px solid #334155", color: "#64748b", fontWeight: "600" }}>
                              <th style={{ padding: "8px 0" }}>Name</th>
                              <th>Key Prefix</th>
                              <th>Status</th>
                              <th>Allowed Domains</th>
                            </tr>
                          </thead>
                          <tbody>
                            {client.licenses.map((lic) => (
                              <tr key={lic.id} style={{ borderBottom: "1px solid #334155", color: "#cbd5e1" }}>
                                <td style={{ padding: "12px 0", fontWeight: "600", color: "#e2e8f0" }}>{lic.name}</td>
                                <td style={{ fontFamily: "monospace", fontSize: "13px", color: "#94a3b8" }}>{lic.keyPrefix}</td>
                                <td>
                                  <span style={{
                                    padding: "2px 8px",
                                    borderRadius: "12px",
                                    fontSize: "11px",
                                    fontWeight: "600",
                                    backgroundColor: lic.status === "active" ? "#064e3b" : "#7f1d1d",
                                    color: lic.status === "active" ? "#34d399" : "#f87171"
                                  }}>
                                    {lic.status}
                                  </span>
                                </td>
                                <td style={{ color: "#94a3b8" }}>{lic.allowedDomains.join(", ") || "*"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Side: Registration Form */}
        <div>
          <div style={{ border: "1px solid #1e293b", padding: "24px", borderRadius: "12px", backgroundColor: "#1e293b", position: "sticky", top: "40px" }}>
            <h2 style={{ fontSize: "18px", fontWeight: "700", marginBottom: "16px", color: "#f1f5f9" }}>Register New Client</h2>
            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#94a3b8", marginBottom: "6px" }}>Company Name</label>
                <input
                  type="text"
                  placeholder="e.g. VirtuPreneur"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: "6px", border: "1px solid #334155", backgroundColor: "#0f172a", color: "#f8fafc" }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#94a3b8", marginBottom: "6px" }}>License Key Name</label>
                <input
                  type="text"
                  placeholder="e.g. Production Key"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: "6px", border: "1px solid #334155", backgroundColor: "#0f172a", color: "#f8fafc" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "600", color: "#94a3b8", marginBottom: "6px" }}>Allowed Domains (comma-separated)</label>
                <input
                  type="text"
                  placeholder="e.g. localhost, virtupreneur.app, *"
                  value={allowedDomainsStr}
                  onChange={(e) => setAllowedDomainsStr(e.target.value)}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: "6px", border: "1px solid #334155", backgroundColor: "#0f172a", color: "#f8fafc" }}
                />
              </div>

              {errorMsg && (
                <div style={{ color: "#f87171", fontSize: "13px", padding: "10px", backgroundColor: "#7f1d1d22", borderRadius: "6px", border: "1px solid #7f1d1d" }}>
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                style={{
                  width: "100%",
                  padding: "12px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: "#38bdf8",
                  color: "#0f172a",
                  fontWeight: "700",
                  cursor: isSubmitting ? "not-allowed" : "pointer",
                  opacity: isSubmitting ? 0.7 : 1,
                  transition: "opacity 0.2s"
                }}
              >
                {isSubmitting ? "Registering..." : "Generate Client & Key"}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* One-Time Display Modal */}
      {showKeyData && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(15, 23, 42, 0.85)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 100,
          backdropFilter: "blur(4px)"
        }}>
          <div style={{
            maxWidth: "500px",
            width: "100%",
            backgroundColor: "#1e293b",
            border: "1px solid #38bdf8",
            borderRadius: "16px",
            padding: "32px",
            boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
            textAlign: "center"
          }}>
            <div style={{ fontSize: "40px", marginBottom: "16px" }}>🔑</div>
            <h2 style={{ fontSize: "24px", fontWeight: "800", color: "#f1f5f9", marginBottom: "8px" }}>Client Registered!</h2>
            <p style={{ color: "#94a3b8", fontSize: "14px", marginBottom: "24px" }}>
              Below is the raw API Secret Key for <strong style={{ color: "#38bdf8" }}>{showKeyData.companyName}</strong>.
              Copy it now. For security reasons, <span style={{ color: "#f87171", fontWeight: "700" }}>it will not be shown again</span>.
            </p>

            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              backgroundColor: "#0f172a",
              padding: "12px 16px",
              borderRadius: "8px",
              border: "1px solid #334155",
              marginBottom: "24px"
            }}>
              <input
                type="text"
                readOnly
                value={showKeyData.rawKey}
                style={{
                  flex: 1,
                  backgroundColor: "transparent",
                  border: "none",
                  color: "#cbd5e1",
                  fontFamily: "monospace",
                  fontSize: "14px",
                  outline: "none"
                }}
              />
              <button
                onClick={copyToClipboard}
                style={{
                  padding: "6px 12px",
                  borderRadius: "4px",
                  border: "none",
                  backgroundColor: copied ? "#059669" : "#38bdf8",
                  color: "#0f172a",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer",
                  minWidth: "75px"
                }}
              >
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>

            <button
              onClick={() => setShowKeyData(null)}
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "6px",
                border: "1px solid #334155",
                backgroundColor: "transparent",
                color: "#94a3b8",
                fontWeight: "600",
                cursor: "pointer"
              }}
            >
              I have copied the key securely
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export async function getServerSideProps() {
  try {
    const data = await getClientProfiles();
    return {
      props: {
        clients: JSON.parse(JSON.stringify(data))
      }
    };
  } catch (err) {
    return {
      props: {
        clients: []
      }
    };
  }
}
