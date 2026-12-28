import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { CopyHexButton } from "./CopyHexButton";

describe("CopyHexButton", () => {
  it("renders the hex color value and accessible copy label", () => {
    const html = renderToStaticMarkup(React.createElement(CopyHexButton, { hex: "#a1b2c3" }));
    expect(html).toContain("#a1b2c3");
    expect(html).toContain('aria-label="Copy colour #a1b2c3"');
  });
});
