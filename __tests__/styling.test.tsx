/**
 * Tests for the back office styling a widget page inherits
 *
 * A widget is shown inside a back office card and should look like the page
 * around it. Most of that is CSS, which jsdom does not lay out or cascade, so
 * these tests pin the two things that can be checked without a browser: the
 * values the stylesheet declares, and the fact that a page adds no padding of
 * its own.
 */

import { readFileSync } from "fs";
import { join } from "path";
import { render } from "@testing-library/react";
import { WidgetLayout } from "@/components/layout/WidgetLayout";
import { DashboardLayout } from "@/components/layout/DashboardLayout";

/**
 * The two files, with their comments taken out
 *
 * Both files explain themselves at length, and those explanations quote the
 * very declarations these tests look for — so a test reading the raw text
 * passes on the comment alone while the rule it describes is gone.
 */
const read = (path: string) =>
  readFileSync(join(process.cwd(), path), "utf-8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

const globalsCss = read("app/globals.css");
const rootLayout = read("app/layout.tsx");

/** The back office's grey scale: Tailwind's slate, under Tailwind's `gray` name */
const BACK_OFFICE_GREYS: [string, string][] = [
  ["50", "#f8fafc"],
  ["100", "#f1f5f9"],
  ["200", "#e2e8f0"],
  ["300", "#cbd5e1"],
  ["400", "#94a3b8"],
  ["500", "#64748b"],
  ["600", "#475569"],
  ["700", "#334155"],
  ["800", "#1e293b"],
  ["900", "#0f172a"],
  ["950", "#020617"],
];

describe("the grey scale", () => {
  it.each(BACK_OFFICE_GREYS)(
    "should define grey %s as the back office's %s",
    (shade, value) => {
      // Defined under Tailwind's `gray` name rather than `slate`, so that the
      // design system's own compiled CSS — which reads these same variables —
      // moves to the back office scale along with the template's classes
      expect(globalsCss).toContain(`--color-gray-${shade}: ${value}`);
    }
  );

  it("should declare the greys in a plain rule, not a theme block", () => {
    // The design system defines these same variables inside `@layer theme`,
    // and a layered declaration loses to an unlayered one whatever order the
    // two stylesheets load in. Tailwind compiles `@theme` into that layer, so
    // moving them there would hand the greys back to the design system.
    expect(globalsCss).toMatch(/:root\s*\{[^}]*--color-gray-500/);
    expect(globalsCss).not.toMatch(/@theme[^}]*--color-gray-500/);
  });
});

describe("the page itself", () => {
  it("should take the back office's typeface", () => {
    expect(globalsCss).toContain("font-family: var(--font-nunito-sans)");
  });

  it("should serve the font itself rather than asking Google for it", () => {
    // The design system's stylesheet opens with an `@import` of Google Fonts
    // for this same font, which the bundler drops, so nothing ever fetches it
    expect(rootLayout).toContain('from "next/font/google"');
    expect(globalsCss).not.toContain("fonts.googleapis.com");
    expect(rootLayout).not.toContain("fonts.googleapis.com");
  });

  it("should put the font on the element the page inherits from", () => {
    // Without this the variable is never defined, `font-family` falls back to
    // a generic sans-serif, and the page loses the typeface altogether while
    // every other sign of it — the import, the loader call — still reads right
    expect(rootLayout).toMatch(/<html[^>]*className=\{nunitoSans\.variable\}/);
  });

  it("should write the page text in grey 500", () => {
    expect(globalsCss).toContain("color: var(--color-gray-500)");
  });

  it("should use the colour of the card it sits in when dark mode is on", () => {
    const darkBlock = globalsCss.slice(
      globalsCss.indexOf("prefers-color-scheme: dark")
    );
    expect(darkBlock).toContain("background: var(--color-gray-800)");
    expect(darkBlock).toContain("color: var(--color-gray-400)");
  });

  it("should beat the design system's own body rule", () => {
    // That rule is unlayered and its stylesheet is imported after this one, so
    // every rule here that styles the page has to outspecify a bare `body`,
    // the light one and the dark one alike
    expect(globalsCss).toMatch(/^\s*html body\s*\{/m);
    expect(globalsCss).not.toMatch(/^\s*body\s*\{/m);
  });
});

describe("page padding", () => {
  // The back office pads the card already — 24 px from "Apply standard widget
  // padding" — and padding here would be added inside that
  it("should leave the spacing to the back office on a widget page", () => {
    const { container } = render(<WidgetLayout>content</WidgetLayout>);

    expect(container.firstChild).not.toHaveClass("p-4");
  });

  it("should leave the spacing to the back office on a full page", () => {
    // This is the layout four of the five example pages use, so it is the one
    // that decides what a developer sees
    const { container } = render(<DashboardLayout>content</DashboardLayout>);

    expect(container.firstChild).not.toHaveClass("p-4");
  });

  it("should still pass a caller's own classes through", () => {
    const { container } = render(
      <WidgetLayout className="custom">content</WidgetLayout>
    );

    expect(container.firstChild).toHaveClass("custom");
  });
});
