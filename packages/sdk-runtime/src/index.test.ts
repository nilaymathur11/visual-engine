import { describe, it, expect, vi, beforeEach } from "vitest";
import { CommandHistoryManager, applyPatches } from "./history";
import { isAllowedOrigin, SecureChannel } from "./channel";

describe("CommandHistoryManager & applyPatches", () => {
  it("should push, undo, and redo patches correctly", () => {
    const manager = new CommandHistoryManager();
    const patch1 = [{ op: "replace" as const, path: "/db/user/username", value: "alice" }];
    const patch2 = [{ op: "replace" as const, path: "/db/user/IsPremium", value: true }];

    manager.push(patch1);
    expect(manager.getUndoStack()).toEqual([patch1]);
    expect(manager.getRedoStack()).toEqual([]);

    manager.push(patch2);
    expect(manager.getUndoStack()).toEqual([patch1, patch2]);

    const undone = manager.undo();
    expect(undone).toEqual(patch2);
    expect(manager.getUndoStack()).toEqual([patch1]);
    expect(manager.getRedoStack()).toEqual([patch2]);

    const redone = manager.redo();
    expect(redone).toEqual(patch2);
    expect(manager.getUndoStack()).toEqual([patch1, patch2]);
    expect(manager.getRedoStack()).toEqual([]);
  });

  it("should apply patches successfully", () => {
    const state = {
      user: {
        username: "nilay_mathur",
        IsPremium: false
      },
      settings: {
        bannerText: "Welcome"
      }
    };

    const patches = [
      { op: "replace" as const, path: "/user/username", value: "bob" },
      { op: "replace" as const, path: "/user/IsPremium", value: true },
      { op: "add" as const, path: "/user/role", value: "admin" }
    ];

    const newState = applyPatches(state, patches);
    expect(newState.user.username).toBe("bob");
    expect(newState.user.IsPremium).toBe(true);
    expect((newState.user as any).role).toBe("admin");
    // Ensure original state is not mutated (immutability check)
    expect(state.user.username).toBe("nilay_mathur");
  });
});

describe("isAllowedOrigin", () => {
  const allowed = ["https://app.example.com"];

  it("accepts an exact allowed origin", () => {
    expect(isAllowedOrigin("https://app.example.com", allowed)).toBe(true);
  });

  it("accepts a localhost origin with any port", () => {
    expect(isAllowedOrigin("http://localhost:5173", allowed)).toBe(true);
    expect(isAllowedOrigin("http://127.0.0.1:3000", allowed)).toBe(true);
  });

  it("rejects a lookalike host that contains localhost", () => {
    expect(isAllowedOrigin("https://evil-localhost.com", allowed)).toBe(false);
  });

  it("rejects a lookalike host that contains visualengine", () => {
    expect(isAllowedOrigin("https://visualengine.evil.com", allowed)).toBe(false);
  });

  it("rejects a bad or empty origin", () => {
    expect(isAllowedOrigin("", allowed)).toBe(false);
    expect(isAllowedOrigin("not a url", allowed)).toBe(false);
    expect(isAllowedOrigin("file:///etc/passwd", allowed)).toBe(false);
  });
});

describe("SecureChannel key validation", () => {
  let channel: SecureChannel;
  let handshakeSuccess: any;
  let handshakeExpired: any;

  beforeEach(() => {
    handshakeSuccess = vi.fn();
    handshakeExpired = vi.fn();

    // Mock document.createElement and body.appendChild to avoid DOM errors in Node
    vi.stubGlobal("document", {
      getElementById: vi.fn().mockReturnValue(null),
      createElement: vi.fn().mockReturnValue({
        style: {},
        innerHTML: ""
      }),
      body: {
        appendChild: vi.fn()
      }
    });

    vi.stubGlobal("window", {
      location: {
        origin: "http://localhost:5173",
        search: "?ve_api_key=VE_TEST_KEY_2026"
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      parent: {
        postMessage: vi.fn()
      }
    });

    // Mock global fetch for licensing validation
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: vi.fn().mockResolvedValue({ valid: true })
      })
    );
  });

  it("should validate the correct API key", async () => {
    channel = new SecureChannel({
      onHandshakeSuccess: handshakeSuccess,
      onHandshakeExpired: handshakeExpired
    });

    channel.init();

    // Flush microtasks
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(handshakeSuccess).toHaveBeenCalled();
    expect(handshakeExpired).not.toHaveBeenCalled();
  });
});
