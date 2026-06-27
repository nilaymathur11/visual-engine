let globalOverrides: Record<string, any> = {};

export function setGlobalOverrides(ovr: Record<string, any>) {
  globalOverrides = ovr;
}

export function getVisualOverride(veId: string, defaultProps: any): any {
  const override = globalOverrides[veId];
  if (!override) return defaultProps;

  const props = { ...defaultProps };
  if (override.className) {
    props.className = override.className;
  }
  if (override.style) {
    props.style = { ...props.style, ...override.style };
  }
  if (override.text) {
    props.children = override.text;
  }
  return props;
}

if (typeof window !== "undefined") {
  (window as any)._ve_getOverride = getVisualOverride;
}
