import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { getViewportMode } from "@/hooks/use-mobile";

const hookPath = resolve(import.meta.dirname, "use-mobile.ts");
const mobileHook = readFileSync(hookPath, "utf8");

describe("useIsMobile", () => {
  it("subscribes to media queries without synchronously setting state in an effect", () => {
    expect(mobileHook).toContain("React.useSyncExternalStore(");
    expect(mobileHook).not.toContain("React.useEffect(");
    expect(mobileHook).not.toContain("setIsMobile(");
  });

  it("treats tablet widths as compact so calendars and secondary forms use touch-first patterns", () => {
    expect(mobileHook).toContain("COMPACT_BREAKPOINT = 1280");
  });

  it.each([
    [767, "mobile"],
    [768, "tablet"],
    [1023, "tablet"],
    [1024, "tablet"],
    [1151, "tablet"],
    [1152, "tablet"],
    [1279, "tablet"],
    [1280, "desktop"],
  ] as const)("maps %s px to the structural %s viewport mode", (width, expected) => {
    expect(getViewportMode(width)).toBe(expected);
  });
});
