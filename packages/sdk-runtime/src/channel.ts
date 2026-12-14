/**
 * True only for an exact allowed origin, a localhost origin, or a
 * visualengine.com subdomain. A substring check lets "evil-localhost.com" in,
 * so we compare the parsed host name instead.
 */
export function isAllowedOrigin(origin: string, allowed: string[]): boolean {
  if (!origin) return false;
  if (allowed.includes(origin)) return true;

  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;

  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
  return host === "visualengine.com" || host.endsWith(".visualengine.com");
}

export class SecureChannel {
  private allowedOrigins: string[];
  private onHandshakeSuccess?: () => void;
  private onHandshakeExpired?: () => void;
  private isHandshakeComplete = false;

  constructor(options?: {
    allowedOrigins?: string[];
    onHandshakeSuccess?: () => void;
    onHandshakeExpired?: () => void;
  }) {
    this.allowedOrigins = options?.allowedOrigins || [
      "http://localhost:5173",
      window.location.origin
    ];
    this.onHandshakeSuccess = options?.onHandshakeSuccess;
    this.onHandshakeExpired = options?.onHandshakeExpired;
  }

  public init() {
    window.addEventListener("message", this.handleMessage);

    // Also check query param directly in case handshake was already established or url has the key
    const urlParams = new URLSearchParams(window.location.search);
    const keyFromUrl = urlParams.get("ve_api_key");
    if (keyFromUrl) {
      this.validateKey(keyFromUrl);
    }

    // Post message to parent that we are ready for handshake
    if (window.parent !== window) {
      window.parent.postMessage({ type: "VE_SANDBOX_READY" }, "*");
    }
  }

  private handleMessage = (event: MessageEvent) => {
    // Assert origin verification
    const isAllowed = isAllowedOrigin(event.origin, this.allowedOrigins);

    if (!isAllowed) {
      console.warn("[SecureChannel] Rejected message from unverified origin:", event.origin);
      return;
    }

    const data = event.data;
    if (data && typeof data === "object") {
      if (data.type === "VE_HANDSHAKE" || data.type === "VE_INITIALIZE") {
        const apiKey = data.apiKey;
        this.validateKey(apiKey, event.origin, event.source as Window);
      }
    }
  };

  private async validateKey(apiKey: string, origin?: string, sourceWindow?: Window) {
    let isValid = false;

    try {
      const licenseServer =
        (window as any)._ve_license_server ||
        "https://visual-engine-licensing.vercel.app/api/validate";
      const response = await fetch(licenseServer, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey, domain: window.location.hostname })
      });
      const data = await response.json();
      isValid = !!data.valid;
    } catch (err) {
      console.error("[SecureChannel] Online license verification failed:", err);
      isValid = false;
    }

    if (isValid) {
      this.isHandshakeComplete = true;
      console.log("[SecureChannel] License key validated successfully.");

      if (sourceWindow && origin) {
        sourceWindow.postMessage({ type: "VE_HANDSHAKE_RESPONSE", status: "SUCCESS" }, origin);
      }

      if (this.onHandshakeSuccess) {
        this.onHandshakeSuccess();
      }
    } else {
      // Only a short prefix goes to the console. A full key in a log is a leaked key.
      console.error("[SecureChannel] License key expired or invalid:", `${apiKey.slice(0, 8)}...`);

      if (sourceWindow && origin) {
        sourceWindow.postMessage({ type: "VE_HANDSHAKE_RESPONSE", status: "EXPIRED" }, origin);
      }

      this.triggerExpiredOverlay();

      if (this.onHandshakeExpired) {
        this.onHandshakeExpired();
      }
    }
  }

  private triggerExpiredOverlay() {
    // Check if overlay already exists
    if (document.getElementById("ve-expired-overlay")) return;

    const overlay = document.createElement("div");
    overlay.id = "ve-expired-overlay";
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(10, 10, 12, 0.85);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fafafa;
      z-index: 2147483647;
      font-family: system-ui, -apple-system, sans-serif;
      text-align: center;
    `;

    overlay.innerHTML = `
      <div style="
        background: rgba(24, 24, 27, 0.6);
        padding: 40px 32px;
        border-radius: 16px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        max-width: 440px;
        width: 90%;
        box-shadow: 0 24px 48px rgba(0, 0, 0, 0.5), 0 0 20px rgba(239, 68, 68, 0.1);
      ">
        <div style="font-size: 48px; margin-bottom: 20px;">⚠️</div>
        <h1 style="color: #ef4444; font-size: 24px; font-weight: 800; margin: 0 0 12px 0; letter-spacing: -0.02em;">
          License Invalid or Expired
        </h1>
        <p style="color: #a1a1aa; font-size: 14px; line-height: 1.6; margin: 0 0 28px 0;">
          Your VisualEngine SDK runtime license key is invalid or has expired. Please verify your workspace configuration credentials or contact administrator.
        </p>
        <div style="
          background: rgba(239, 68, 68, 0.1);
          border: 1px dashed rgba(239, 68, 68, 0.2);
          border-radius: 8px;
          padding: 10px;
          font-size: 12px;
          color: #fca5a5;
          font-family: monospace;
        ">
          Status: VE_LICENSE_EXPIRED
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
  }

  public destroy() {
    window.removeEventListener("message", this.handleMessage);
    const overlay = document.getElementById("ve-expired-overlay");
    if (overlay) {
      overlay.remove();
    }
  }
}
