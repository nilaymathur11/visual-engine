import { useEffect, useState } from "react";

export type ViewportSize = "mobile" | "tablet" | "desktop";

export const MOBILE_MAX_WIDTH = 640;
export const TABLET_MAX_WIDTH = 1024;

function getSize(width: number): ViewportSize {
  if (width < MOBILE_MAX_WIDTH) return "mobile";
  if (width < TABLET_MAX_WIDTH) return "tablet";
  return "desktop";
}

/**
 * Reports the browser width and a simple size label.
 * Use it to stack the studio panes on tablets and phones.
 */
export function useViewport() {
  const [width, setWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : TABLET_MAX_WIDTH
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    onResize();
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  return {
    width,
    size: getSize(width),
    isMobile: width < MOBILE_MAX_WIDTH,
    isNarrow: width < TABLET_MAX_WIDTH,
    isWide: width >= TABLET_MAX_WIDTH
  };
}
