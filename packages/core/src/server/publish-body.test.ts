import { describe, it, expect } from "vitest";
import { buildPullRequestBody } from "./publish-body";
import {
  findSaveLockConflict,
  findPublishLockConflict
} from "./lock-check";
import { sanitizePageDraftState } from "../sync/PageDraftStore";

describe("buildPullRequestBody", () => {
  it("adds the editor name and draft comments to the PR body", () => {
    const body = buildPullRequestBody({
      note: "Fix the welcome heading",
      authorName: "Asha",
      comments: [
        { text: "Use the short heading", element: "<h1>", author: "Asha" },
        { text: "Check this line" }
      ],
      tenant: "demo-tenant",
      baseBranch: "main",
      files: ["src/App.tsx"]
    });

    expect(body).toContain("Fix the welcome heading");
    expect(body).toContain("Edited by: Asha");
    expect(body).toContain("Draft comments:");
    expect(body).toContain("- [<h1>] Use the short heading (by Asha)");
    expect(body).toContain("- Check this line");
    expect(body).toContain("Tenant: demo-tenant");
    expect(body).toContain("- src/App.tsx");
  });
});

describe("draft locks and comments", () => {
  it("keeps locks, comments and author in a valid draft", () => {
    const result = sanitizePageDraftState({
      author: "Asha",
      db: { settings: { bannerText: "Hello" } },
      locks: {
        "src/App.tsx:InnerApp:h1:37:8": {
          locked: true,
          veId: "src/App.tsx:InnerApp:h1:37:8",
          filePath: "src/App.tsx",
          dbTable: "settings",
          dbColumn: "bannerText",
          scope: "id",
          label: "<h1> Hello",
          lockedBy: "Asha",
          lockedAt: 123
        }
      },
      comments: [
        {
          id: "comment-1",
          veId: "src/App.tsx:InnerApp:h1:37:8",
          element: "<h1>",
          text: "Keep this short",
          author: "Asha",
          createdAt: 456
        }
      ]
    });
    expect(result.ok).toBe(true);
  });

  it("rejects bad locks and comments", () => {
    expect(
      sanitizePageDraftState({
        locks: { a: { locked: false, veId: "a" } }
      }).ok
    ).toBe(false);
    expect(
      sanitizePageDraftState({
        comments: [
          { id: "c1", veId: "a", text: "x".repeat(301) }
        ]
      }).ok
    ).toBe(false);
    expect(
      sanitizePageDraftState({
        author: "a\nb"
      }).ok
    ).toBe(false);
  });

  it("refuses a save that changes a locked value but allows other saves", () => {
    const lockId = "src/App.tsx:InnerApp:h1:37:8";
    const locks = {
      [lockId]: {
        locked: true as const,
        veId: lockId,
        dbTable: "settings",
        dbColumn: "bannerText",
        label: "<h1> Welcome"
      }
    };
    const stored = { db: { settings: { bannerText: "Welcome" } } };

    expect(
      findSaveLockConflict(locks, stored, {
        db: { settings: { bannerText: "Hacked" } }
      })
    ).toContain("locked");
    expect(
      findSaveLockConflict(locks, stored, {
        db: { settings: { bannerText: "Welcome" } }
      })
    ).toBeNull();
    expect(
      findSaveLockConflict(locks, stored, {
        db: { settings: { bannerText: "Welcome", other: "New" } }
      })
    ).toBeNull();
  });

  it("refuses a publish for a locked id or path", () => {
    const lockId = "src/App.tsx:InnerApp:h1:37:8";
    const locks = {
      [lockId]: {
        locked: true as const,
        veId: lockId,
        filePath: "src/App.tsx",
        label: "<h1> Welcome"
      }
    };
    expect(
      findPublishLockConflict(locks, {
        overrides: {
          [lockId]: { veId: lockId, filePath: "src/App.tsx", text: "Hacked" }
        }
      })
    ).toContain("locked");
    expect(
      findPublishLockConflict(locks, {
        overrides: {
          "src/App.tsx:InnerApp:a:40:4": {
            veId: "src/App.tsx:InnerApp:a:40:4",
            filePath: "src/App.tsx",
            href: "https://example.com"
          }
        }
      })
    ).toBeNull();

    const pathLocks = {
      "path:src/App.tsx": {
        locked: true as const,
        veId: "node:component:App",
        filePath: "src/App.tsx",
        scope: "path" as const,
        label: "App"
      }
    };
    expect(
      findPublishLockConflict(pathLocks, {
        overrides: {
          "src/App.tsx:InnerApp:a:40:4": {
            veId: "src/App.tsx:InnerApp:a:40:4",
            filePath: "src/App.tsx",
            href: "https://example.com"
          }
        }
      })
    ).toContain("locked");
  });
});
