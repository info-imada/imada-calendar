import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const globalStyles = readFileSync("src/app/globals.css", "utf8");
const controlStyles = [
  readFileSync("src/components/ui/input.tsx", "utf8"),
  readFileSync("src/components/ui/select.tsx", "utf8"),
  readFileSync("src/components/ui/textarea.tsx", "utf8"),
].join("\n");

function themeBlock(selector: string) {
  const match = globalStyles.match(
    new RegExp(`${selector}\\s*\\{([\\s\\S]*?)\\n\\}`, "m"),
  );

  expect(match, `Missing theme block: ${selector}`).toBeTruthy();
  return match?.[1] ?? "";
}

describe("product design token contract", () => {
  it("defines shared density, layout and touch targets", () => {
    // Operational collections use the available canvas; reading surfaces own their local measure.
    expect(globalStyles).toContain("--content-max: none");
    expect(globalStyles).toContain("--touch-target: 2.75rem");
    expect(globalStyles).toContain(".intentional-scroll");
  });

  it("provides safe mobile and reduced-motion behavior", () => {
    expect(globalStyles).toContain("env(safe-area-inset-bottom)");
    expect(globalStyles).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("keeps the explicit next-themes contract and balanced tokens", () => {
    expect(globalStyles).toMatch(/:root,\s*\.dark\s*\{/);
    expect(globalStyles).toMatch(/\.light\s*\{/);
    expect(globalStyles).toContain("--text-page-title");
    expect(globalStyles).toContain("--stat-pill-height");
    expect(globalStyles).toContain("--input-border");
    expect(globalStyles.match(/--brand-rgb\s*:/g)?.length).toBe(2);
    expect(globalStyles.match(/--success-rgb\s*:/g)?.length).toBe(2);
    expect(globalStyles).not.toMatch(/:root:not\(\.dark\)/);
  });

  it("keeps neutral surfaces achromatic in both themes", () => {
    const dark = themeBlock(":root,\\s*\\.dark");
    const light = themeBlock("\\.light");

    for (const token of [
      "background",
      "card",
      "popover",
      "secondary",
      "muted",
      "accent",
      "surface-1",
      "surface-2",
      "surface-3",
      "surface-inset",
    ]) {
      const darkValue = dark.match(new RegExp(`--${token}:\\s*(#[0-9a-f]{6})`, "i"))?.[1];
      const lightValue = light.match(new RegExp(`--${token}:\\s*(#[0-9a-f]{6})`, "i"))?.[1];

      expect(darkValue, `Missing dark --${token}`).toMatch(/^#([0-9a-f]){6}$/i);
      expect(lightValue, `Missing light --${token}`).toMatch(/^#([0-9a-f]){6}$/i);

      for (const value of [darkValue, lightValue]) {
        const [, red, green, blue] = value?.match(/^#(..)(..)(..)$/) ?? [];
        expect(red, `${token} is not neutral: ${value}`).toBe(green);
        expect(green, `${token} is not neutral: ${value}`).toBe(blue);
      }
    }
  });

  it("separates the input surface from its visible border token", () => {
    expect(globalStyles).toContain("--color-input: var(--input-border)");
    expect(globalStyles).toContain("--color-input-surface: var(--input)");
    expect(controlStyles).toContain("border-input bg-input-surface");
  });
});

function luminance(hex: string) {
  const rgb = hex.match(/\w\w/g)!.map((part) => parseInt(part, 16) / 255).map((c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}
describe("Direction C accessible color pairs", () => {
  it("uses dark text on the IMADA primary fill", () => {
    expect(contrast("7cbb3b", "17220f")).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps link and secondary copy readable on each neutral surface", () => {
    for (const [fg, bg] of [["3a651a", "ffffff"], ["666666", "f7f7f7"], ["b3dc86", "1c1c1c"], ["a3a3a3", "171717"]]) {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
