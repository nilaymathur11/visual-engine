import { describe, it, expect } from "vitest";
import { findSaveLockConflict, findPublishLockConflict } from "./lock-check";
import type { PageDraftState } from "../sync/PageDraftStore";

const locks: NonNullable<PageDraftState["locks"]> = {
  "src/App.tsx:App:h1:3:4": {
    locked: true,
    veId: "src/App.tsx:App:h1:3:4",
    filePath: "src/App.tsx",
    label: "Heading"
  },
  "db:settings.bannerText": {
    locked: true,
    veId: "db:settings.bannerText",
    dbTable: "settings",
    dbColumn: "bannerText",
    label: "Banner"
  },
  "path:src/Hero.tsx": {
    locked: true,
    veId: "path:src/Hero.tsx",
    filePath: "src/Hero.tsx",
    scope: "path",
    label: "Hero section"
  }
};

describe("findSaveLockConflict", () => {
  it("allows a save when there are no locks", () => {
    expect(findSaveLockConflict(undefined, undefined, { db: { settings: { bannerText: "New" } } })).toBeNull();
  });

  it("refuses a changed database value on a locked column", () => {
    const stored = { db: { settings: { bannerText: "Old" } } };
    expect(findSaveLockConflict(locks, stored, { db: { settings: { bannerText: "New" } } })).toContain(
      "settings.bannerText is locked"
    );
    expect(
      findSaveLockConflict(locks, stored, {
        mutations: [{ table: "settings", column: "bannerText", value: "New" }]
      })
    ).toContain("settings.bannerText is locked");
  });

  it("allows the same database value and other columns", () => {
    const stored = { db: { settings: { bannerText: "Old", other: 1 } } };
    expect(findSaveLockConflict(locks, stored, { db: { settings: { bannerText: "Old" } } })).toBeNull();
    expect(findSaveLockConflict(locks, stored, { db: { settings: { other: 2 } } })).toBeNull();
  });

  it("refuses a changed offset or style for a locked element id", () => {
    const id = "src/App.tsx:App:h1:3:4";
    expect(
      findSaveLockConflict(locks, undefined, { offsets: { [id]: { x: 10, y: 0 } } })
    ).toContain("Heading");
    expect(
      findSaveLockConflict(locks, undefined, { styles: { [id]: { color: "#fff" } } })
    ).toContain("Heading");
    expect(findSaveLockConflict(locks, undefined, { offsets: { "other": { x: 1, y: 1 } } })).toBeNull();
  });

  it("refuses a changed override for a locked element", () => {
    const id = "src/App.tsx:App:h1:3:4";
    expect(
      findSaveLockConflict(locks, undefined, { overrides: { [id]: { veId: id, text: "New" } } })
    ).toContain("Heading");
  });
});

describe("findPublishLockConflict", () => {
  it("refuses a publish override for a locked element id", () => {
    const id = "src/App.tsx:App:h1:3:4";
    expect(
      findPublishLockConflict(locks, {
        overrides: { [id]: { veId: id, filePath: "src/App.tsx", text: "New" } }
      })
    ).toContain("Heading");
  });

  it("refuses a publish override for a path locked as a section", () => {
    expect(
      findPublishLockConflict(locks, {
        overrides: {
          "other-id": { veId: "other-id", filePath: "src/Hero.tsx", text: "New" }
        }
      })
    ).toContain("Hero section");
  });

  it("refuses publish offsets, styles and db keys for locked targets", () => {
    const id = "src/App.tsx:App:h1:3:4";
    expect(findPublishLockConflict(locks, { offsets: { [id]: { x: 1, y: 2 } } })).toContain("Heading");
    expect(findPublishLockConflict(locks, { styles: { [id]: { bold: true } } })).toContain("Heading");
    expect(findPublishLockConflict(locks, { db: { settings: { bannerText: "New" } } })).toContain(
      "settings.bannerText is locked"
    );
  });

  it("allows a publish for other files and elements", () => {
    expect(
      findPublishLockConflict(locks, {
        overrides: {
          "other-id": { veId: "other-id", filePath: "src/Footer.tsx", text: "New" }
        },
        offsets: { other: { x: 1, y: 2 } },
        db: { settings: { other: "ok" } }
      })
    ).toBeNull();
    expect(findPublishLockConflict(undefined, { offsets: { x: { x: 1, y: 2 } } })).toBeNull();
  });
});
