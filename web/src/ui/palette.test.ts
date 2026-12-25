import { expect, it } from "vitest";
import * as theme from "./theme";

// Vitest blanks every .css import, so the file is read as a file.
const { readFileSync } = await import("node:fs" as string) as { readFileSync(path: URL, encoding: "utf8"): string };

/** Every colour the theme owns, however deep it is kept. */
function owned(v: unknown, into = new Set<string>(["#000000"])): Set<string> {
  if (typeof v === "string") { if (/^#[0-9a-f]{6}$/i.test(v)) into.add(v.toUpperCase()); }
  else if (typeof v === "object" && v !== null) for (const x of Object.values(v)) owned(x, into);
  return into;
}
const hex = (n: number): string => n.toString(16).padStart(2, "0").toUpperCase();

it("lets the new screens' stylesheets hold no colour the theme does not (AGENTS.md: never a second palette)", () => {
  const ours = owned(theme);
  const strays: string[] = [];
  let seen = 0;
  for (const name of ["home", "pages", "scope", "findit", "buttons"]) {
    const css = readFileSync(new URL(`../styles/${name}.css`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, block] of css.matchAll(/\{([^{}]*)\}/g)) {
      const colours = [
        ...[...block!.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((m) => m[1]!.length === 3 ? [...m[1]!].map((d) => d + d).join("") : m[1]!),
        ...[...block!.matchAll(/(?:rgba?\(|--f-veil:)(\d+),(\d+),(\d+)/g)].map((m) => [m[1], m[2], m[3]].map((n) => hex(Number(n))).join("")),
      ];
      for (const c of colours) {
        seen++;
        if (!ours.has(`#${c.toUpperCase()}`)) strays.push(`${name}: #${c}`);
      }
    }
  }
  expect(seen).toBeGreaterThan(60);
  expect(strays).toEqual([]);
});
