import { VisualEngine, useVisualEngine } from "@visualengine/core";
import { bootstrapVisualEngine } from "@visualengine/sdk-runtime";

// Initialize SDK Loader gate
bootstrapVisualEngine();

export default function App() {
  return (
    <VisualEngine>
      <InnerApp />
    </VisualEngine>);

}

function InnerApp() {
  const { draftDb, executeDbMutation } = useVisualEngine();

  return (
    <div style={{ padding: "10px", fontFamily: "sans-serif" }}>
      {/* App header with the VisualEngine logo */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
        <svg xmlns="http://www.w3.org/2000/svg" width="176" height="32" viewBox="0 0 220 40" fill="none" aria-label="VisualEngine logo">
          <defs>
            <linearGradient id="ve-app-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#863bff" />
              <stop offset="1" stopColor="#4f46e5" />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="40" height="40" rx="10" fill="url(#ve-app-bg)" />
          <path d="M10 11 L20 29 L30 11" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <circle cx="20" cy="29" r="3" fill="#22d3ee" />
          <text x="52" y="27" fontFamily="Outfit, Inter, system-ui, sans-serif" fontSize="22" fontWeight="800" fill="#818cf8">VisualEngine</text>
        </svg>
      </div>
      {/* Dynamic Inline Edit Banner Title */}
      <div style={{ marginBottom: "24px" }}>
        <h1
          style={{
            fontSize: "28px",
            fontWeight: 800,
            color: "hsl(var(--text-main))",
            margin: 0,
            display: "inline-block"
          }}>
          
          {draftDb.settings.bannerText}
        </h1>
      </div>

      {/* Image and link editing demo */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
        <img src="/logo.svg" alt="VisualEngine logo" width={28} height={28} />
        <a
          href="https://github.com/nilaymathur11/visual-engine"
          style={{ color: "hsl(var(--primary))", fontSize: "13px", fontWeight: 600 }}>{"Project repository"}


        </a>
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
        }}>
        
        {/* Card 1: User Profile Settings */}
        <div
          style={{
            border: "1px solid #e2e8f0",
            borderRadius: "6px",
            padding: "12px",
            background: "#ffffff"
          }}>
          
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "18px" }}>👤</span>
            <div style={{ flex: 1 }}>
              <h4 style={{ color: "#334155", margin: 0, fontSize: "14px" }}>{"Settings"}

              </h4>
              <div style={{ display: "flex", alignItems: "center", gap: "4px", marginTop: "2px" }}>
                <span style={{ fontSize: "12px", color: "#64748b" }}>username: </span>
                <span style={{ fontSize: "12px", color: "#334155", fontWeight: "bold" }}>
                  {draftDb.user.username}
                </span>
              </div>
            </div>

            <div style={{ paddingLeft: "8px" }}>
              {draftDb.user.IsPremium ?
              <span
                style={{
                  fontSize: "11px",
                  background: "#fef3c7",
                  color: "#d97706",
                  padding: "3px 8px",
                  borderRadius: "10px",
                  fontWeight: 700,
                  border: "1px solid #fde68a"
                }}>
                
                  ⭐ Premium Account
                </span> :

              <span
                style={{
                  fontSize: "11px",
                  background: "#f1f5f9",
                  color: "#64748b",
                  padding: "3px 8px",
                  borderRadius: "10px",
                  fontWeight: 500
                }}>
                
                  Free Plan User
                </span>
              }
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
          }}>
          
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "8px",
              borderRadius: "6px",
              border: "1px dashed #cbd5e1"
            }}>
            
            <input
              type="checkbox"
              checked={draftDb.user.IsPremium ?? false}
              onChange={(e) => executeDbMutation("user", "IsPremium", e.target.checked)}
              style={{ width: "16px", height: "16px", cursor: "pointer" }} />
            
            <label
              onClick={() => executeDbMutation("user", "IsPremium", !draftDb.user.IsPremium)}
              style={{
                fontSize: "13px",
                fontWeight: 600,
                color: "#334155",
                cursor: "pointer"
              }}>
              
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
          }}>
          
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
            }}>
            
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
                }}>
                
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
              }} />
            
          </div>
        </div>
      </div>
    </div>);

}