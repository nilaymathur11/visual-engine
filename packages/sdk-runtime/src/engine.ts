import { SecureChannel } from "./channel.js";

export function initEngine() {
  console.log("[VisualEngine SDK Engine] Starting edit-mode developer engine...");

  // Initialize Secure Channel origin and license checks
  const channel = new SecureChannel({
    onHandshakeSuccess: () => {
      console.log("[VisualEngine SDK Engine] Handshake succeeded! Sandbox active.");
      setupDevUI();
    },
    onHandshakeExpired: () => {
      console.error("[VisualEngine SDK Engine] Handshake failed or key is expired.");
    }
  });

  channel.init();
}

function setupDevUI() {
  // Add a subtle border or floating indicator to show SDK Runtime is active
  if (document.getElementById("ve-sdk-indicator")) return;

  const indicator = document.createElement("div");
  indicator.id = "ve-sdk-indicator";
  indicator.style.cssText = `
    position: fixed;
    bottom: 12px;
    left: 12px;
    background: rgba(15, 15, 20, 0.85);
    border: 1px solid rgba(0, 255, 255, 0.3);
    border-radius: 20px;
    padding: 6px 12px;
    font-size: 11px;
    color: #00ffff;
    font-family: sans-serif;
    z-index: 999999;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    gap: 6px;
    user-select: none;
    pointer-events: none;
  `;
  indicator.innerHTML = `<span style="width: 8px; height: 8px; border-radius: 50%; background: #00ffff; display: inline-block;"></span> VisualEngine SDK Runtime Active`;
  document.body.appendChild(indicator);
}
