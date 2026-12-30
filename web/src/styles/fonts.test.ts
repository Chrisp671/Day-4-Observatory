import { describe, expect, it } from "vitest";

const only = (found: Record<string, unknown>): string => Object.values(found)[0] as string;
const index = only(import.meta.glob("../../public/ATTRIBUTION.md", { eager: true, query: "?raw", import: "default" }));
// Vitest blanks every .css import, so the file is read as a file.
const { readFileSync } = await import("node:fs" as string) as { readFileSync(path: URL, encoding: "utf8"): string };
const css = readFileSync(new URL("./fonts.css", import.meta.url), "utf8");
/** Each file as a data: address, which is how its bytes can be read here. */
const files = Object.entries(import.meta.glob("../fonts/*", { eager: true, query: "?inline", import: "default" }) as Record<string, string>)
  .map(([path, data]) => ({ path, bytes: Uint8Array.from(atob(data.slice(data.indexOf(",") + 1)), (c) => c.charCodeAt(0)) }));

describe("the lettering carried with the app (DEC-095)", () => {
  it("is recorded, file by file, with the bytes it really has", async () => {
    const listed = [...index.matchAll(/^\| `([\w-]+\.woff2)` \| \S+ \| `([0-9a-f]{64})` \|$/gm)].map((m) => `${m[1]} ${m[2]}`);
    const real = await Promise.all(files.map(async ({ path, bytes }) => {
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      return `${path.slice("../fonts/".length)} ${[...digest].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    }));
    expect(real).toHaveLength(14);
    expect(listed.sort()).toEqual(real.sort());
  });
  it("is all used, and nothing else is asked for", () => {
    expect([...css.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1]).sort()).toEqual(files.map((f) => f.path).sort());
  });
});
