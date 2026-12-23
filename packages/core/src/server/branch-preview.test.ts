import { describe, it, expect } from "vitest";
import { diffBranchFile, diffVisualFile, extractVisualElements } from "./branch-preview";

describe("branch preview visual diff", () => {
  it("finds changed text, class and style values", () => {
    const base = `
      export function Page() {
        return (
          <div>
            <button className="old" style={{ color: "red" }}>
              DripCheck
            </button>
          </div>
        );
      }
    `;
    const head = `
      export function Page() {
        return (
          <div>
            <button className="new" style={{ color: "blue" }}>
              SCAN DRIP
            </button>
          </div>
        );
      }
    `;
    const changes = diffVisualFile("app/stores/page.tsx", base, head);
    const values = Object.values(changes);
    expect(values.length).toBe(1);
    expect(values[0].veId).toBe("app/stores/page.tsx:Page:button:5:12");
    expect(values[0].text).toBe("SCAN DRIP");
    expect(values[0].className).toBe("new");
    expect(values[0].style).toEqual({ color: "blue" });
  });

  it("finds text changes inside a React component child", () => {
    const base = `
      export function StoresPage() {
        return (
          <Link href="/">
            <ArrowLeft />
            DripCheck
          </Link>
        );
      }
    `;
    const head = base.replace("DripCheck", "SCAN DRIP");
    const diff = diffBranchFile("app/stores/page.tsx", base, head);
    expect(diff.textReplacements).toEqual([{ oldText: "DripCheck", newText: "SCAN DRIP" }]);
  });

  it("keeps one change when a text edit removes source lines", () => {
    const base = `
      export function StoresPage() {
        return (
          <main>
            <h1>
              Search by store
            </h1>
            <p className="intro">Hello</p>
            <button>Find</button>
          </main>
        );
      }
    `;
    const head = `
      export function StoresPage() {
        return (
          <main>
            <h1>{"Search shops near you"}</h1>
            <p className="intro">Hello</p>
            <button>Find</button>
          </main>
        );
      }
    `;
    const diff = diffBranchFile("app/stores/page.tsx", base, head);
    expect(Object.keys(diff.overrides)).toHaveLength(1);
    const only = Object.values(diff.overrides)[0] as any;
    expect(only.text).toBe("Search shops near you");
    expect(only.veId).toBe("app/stores/page.tsx:StoresPage:h1:5:12");
  });

  it("returns no changes for equal files and skips non-visual tags", () => {
    const code = `
      export function Page() {
        return <div><script>{"x"}</script><p>Same</p></div>;
      }
    `;
    expect(diffVisualFile("app/page.tsx", code, code)).toEqual({});
    const elements = extractVisualElements(code, "app/page.tsx");
    expect([...elements.values()].some((item) => item.veId.includes(":script:"))).toBe(false);
  });
});
