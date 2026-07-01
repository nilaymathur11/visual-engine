import React from "react";
import { getClientProfiles } from "../lib/licensing.js";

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
  return (
    <div style={{ padding: "40px", fontFamily: "sans-serif", backgroundColor: "#0f172a", color: "#f8fafc", minHeight: "100vh" }}>
      <h1 style={{ fontSize: "28px", fontWeight: "bold", marginBottom: "24px" }}>VisualEngine Client Registry</h1>
      <div style={{ display: "grid", gap: "20px" }}>
        {clients.map((client) => (
          <div key={client.id} style={{ border: "1px solid #334155", padding: "20px", borderRadius: "8px", backgroundColor: "#1e293b" }}>
            <h2 style={{ fontSize: "20px", fontWeight: "600", marginBottom: "8px" }}>{client.companyName}</h2>
            <p style={{ fontSize: "14px", color: "#94a3b8", marginBottom: "16px" }}>Client ID: {client.id} | Joined: {new Date(client.createdAt).toLocaleDateString()}</p>
            <div>
              <h3 style={{ fontSize: "16px", fontWeight: "600", marginBottom: "8px", color: "#38bdf8" }}>Active Licenses</h3>
              {client.licenses.length === 0 ? (
                <p style={{ color: "#64748b", fontSize: "14px" }}>No licenses registered.</p>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid #334155", textAlign: "left", color: "#94a3b8" }}>
                      <th style={{ padding: "8px 0" }}>Name</th>
                      <th>Key Prefix</th>
                      <th>Status</th>
                      <th>Allowed Domains</th>
                    </tr>
                  </thead>
                  <tbody>
                    {client.licenses.map((lic) => (
                      <tr key={lic.id} style={{ borderBottom: "1px solid #334155" }}>
                        <td style={{ padding: "12px 0", fontWeight: "500" }}>{lic.name}</td>
                        <td style={{ fontFamily: "monospace", color: "#cbd5e1" }}>{lic.keyPrefix}</td>
                        <td>
                          <span style={{
                            padding: "2px 8px",
                            borderRadius: "12px",
                            fontSize: "12px",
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
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// getServerSideProps to fetch clients directly from DB on load using Prisma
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
