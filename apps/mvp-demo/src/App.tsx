import { useState, useEffect } from "react";
import { VisualEngine, useVisualEngine } from "@visualengine/core";
import { bootstrapVisualEngine } from "@visualengine/sdk-runtime";

// Initialize SDK Loader gate
bootstrapVisualEngine();

// -------------------------------------------------------------
// Mock Database State (Visual Engine Live Sync Simulation)
// -------------------------------------------------------------
interface MockDB {
  user: {
    username: string;
    IsPremium: boolean;
    role: string;
  };
  settings: {
    bannerText: string;
  };
}

const INITIAL_DB: MockDB = {
  user: {
    username: "nilay_mathur",
    IsPremium: false,
    role: "User"
  },
  settings: {
    bannerText: "Welcome to visualengine-demo"
  }
};

export default function App() {
  // Persisted Database State (synced to LocalStorage)
  const [db, setDb] = useState<MockDB>(() => {
    const stored = localStorage.getItem("ve_mock_db");
    return stored ? JSON.parse(stored) : INITIAL_DB;
  });

  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>(() => {
    const stored = localStorage.getItem("ve_offsets");
    return stored ? JSON.parse(stored) : {};
  });

  useEffect(() => {
    localStorage.setItem("ve_mock_db", JSON.stringify(db));
  }, [db]);

  useEffect(() => {
    localStorage.setItem("ve_offsets", JSON.stringify(offsets));
  }, [offsets]);

  return (
    <VisualEngine db={db} setDb={setDb} offsets={offsets} setOffsets={setOffsets}>
      <InnerApp />
    </VisualEngine>
  );
}

function InnerApp() {
  const { draftDb, executeDbMutation } = useVisualEngine();

  return (
    <div style={{ padding: "10px", fontFamily: "sans-serif" }}>
      {/* Dynamic Inline Edit Banner Title */}
      <div style={{ marginBottom: "24px" }}>
        <h1
          style={{
            fontSize: "28px",
            fontWeight: 800,
            color: "#1e293b",
            margin: 0,
            display: "inline-block"
          }}
        >
          {draftDb.settings.bannerText}
        </h1>
      </div>

      {/* Grid of Interactive Draggable Cards */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          position: "relative",
          padding: "20px",
          border: "1px solid #e2e8f0",
          borderRadius: "8px"
        }}
      >
        {/* Card 1: User Profile Settings */}
        <div
          style={{
            border: "1px solid #e2e8f0",
            borderRadius: "6px",
            padding: "12px",
            background: "#ffffff"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "18px" }}>👤</span>
            <div style={{ flex: 1 }}>
              <h4 style={{ color: "#334155", margin: 0, fontSize: "14px" }}>
                User Profile Settings
              </h4>
              <div style={{ display: "flex", alignItems: "center", gap: "4px", marginTop: "2px" }}>
                <span style={{ fontSize: "12px", color: "#64748b" }}>username: </span>
                <span style={{ fontSize: "12px", color: "#334155", fontWeight: "bold" }}>
                  {draftDb.user.username}
                </span>
              </div>
            </div>

            <div style={{ paddingLeft: "8px" }}>
              {draftDb.user.IsPremium ? (
                <span
                  style={{
                    fontSize: "11px",
                    background: "#fef3c7",
                    color: "#d97706",
                    padding: "3px 8px",
                    borderRadius: "10px",
                    fontWeight: 700,
                    border: "1px solid #fde68a"
                  }}
                >
                  ⭐ Premium Account
                </span>
              ) : (
                <span
                  style={{
                    fontSize: "11px",
                    background: "#f1f5f9",
                    color: "#64748b",
                    padding: "3px 8px",
                    borderRadius: "10px",
                    fontWeight: 500
                  }}
                >
                  Free Plan User
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Card 2: Premium Features Switch */}
        <div
          style={{
            border: "1px solid #e2e8f0",
            borderRadius: "6px",
            padding: "12px",
            background: "#ffffff"
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "8px",
              borderRadius: "6px",
              border: "1px dashed #cbd5e1"
            }}
          >
            <input
              type="checkbox"
              checked={draftDb.user.IsPremium}
              onChange={(e) => executeDbMutation("user", "IsPremium", e.target.checked)}
              style={{ width: "16px", height: "16px", cursor: "pointer" }}
            />
            <label
              onClick={() => executeDbMutation("user", "IsPremium", !draftDb.user.IsPremium)}
              style={{
                fontSize: "13px",
                fontWeight: 600,
                color: "#334155",
                cursor: "pointer"
              }}
            >
              Enable Premium Features (Live Database Bind)
            </label>
          </div>
        </div>

        {/* Card 3: Sensitive Security Credentials */}
        <div
          style={{
            border: "1px solid #e2e8f0",
            borderRadius: "6px",
            padding: "12px",
            background: "#ffffff"
          }}
        >
          <div
            data-ve-sensitive="true"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              padding: "10px",
              borderRadius: "6px",
              border: "1px solid #fee2e2",
              backgroundColor: "#fef2f2"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label style={{ fontSize: "12px", fontWeight: 600, color: "#991b1b" }}>
                Update Secret password (Locked Field)
              </label>
              <span
                style={{
                  fontSize: "9px",
                  background: "#fca5a5",
                  color: "#991b1b",
                  padding: "1px 6px",
                  borderRadius: "4px",
                  fontWeight: 700
                }}
              >
                🔒 SENSITIVE
              </span>
            </div>
            <input
              type="password"
              value="secret123"
              disabled
              style={{
                padding: "8px",
                border: "1px solid #f87171",
                borderRadius: "4px",
                width: "100%",
                outline: "none",
                backgroundColor: "#ffffff",
                color: "#991b1b"
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
