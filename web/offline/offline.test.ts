import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COPY_WORDS, keepCopy } from "../src/app/offline";
import { filesToKeep, nameBuild, worker } from "./plugin";

let dir = "";
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "day4-")); });
afterEach(() => rmSync(dir, { recursive: true }));
const put = (name: string, body: string | Buffer): void => {
  mkdirSync(join(dir, name, ".."), { recursive: true });
  writeFileSync(join(dir, name), body);
};

describe("the copy kept on a device", () => {
  it("lists every file the app needs, by its own bytes, and not what it does not", () => {
    for (const n of ["index.html", "assets/index-a.js", "charts/Ori.json"]) put(n, n);
    for (const n of ["sw.js", "share.jpg", "icon-512.png", "zips/ATTRIBUTION.md"]) put(n, n);
    const files = filesToKeep(dir);
    expect(Object.keys(files)).toEqual(["assets/index-a.js", "charts/Ori.json", "index.html"]);
    expect(files["index.html"]).toBe(createHash("sha256").update("index.html").digest("base64"));
    put("index.html", "changed");
    expect(filesToKeep(dir)["index.html"]).not.toBe(files["index.html"]);
  });
  it("will not quietly grow past what a data plan should pay for", () => {
    put("big.bin", Buffer.alloc(4_000_001));
    expect(() => filesToKeep(dir)).toThrow(/4000001/);
  });
  it("names a version by every file in it, and writes the name in its page", () => {
    const name = (chart: string): string => {
      put("index.html", "<head></head>");
      put("charts/Ori.json", chart);
      const build = nameBuild(dir);
      expect(readFileSync(join(dir, "index.html"), "utf8")).toContain(`<meta name="day4-build" content="${build}">`);
      return build;
    };
    const first = name("one");
    expect(name("one")).toBe(first);
    expect(name("two")).not.toBe(first);
    put("index.html", "no head");
    expect(() => nameBuild(dir)).toThrow(/no one place/);
  });
  it("is a script with its list in front", () => {
    expect(worker("a1", { "index.html": "abc" })).toMatch(/^const BUILD = "a1";\nconst FILES = \{\n "index\.html": "abc"\n\};\n\/\//);
    expect(() => new Function("self", worker("a1", {}))({ addEventListener: () => {} })).not.toThrow();
  });
  it("never goes on saying it is saving when nothing is being saved", async () => {
    vi.useFakeTimers();
    try {
      let says: boolean | null = null, changed = (): void => {};
      const worker = { postMessage: (_: unknown, [port]: MessagePort[]) => port!.postMessage(says) };
      const workers = { controller: worker, getRegistration: async () => ({ active: worker }), register: async () => ({}),
        addEventListener: (_: string, f: () => void) => { changed = f; } };
      const win = { navigator: { serviceWorker: workers, onLine: true }, document: { readyState: "complete", querySelector: () => null }, setTimeout, clearTimeout };
      const copy = keepCopy(win as unknown as Window & typeof globalThis, () => {});
      const said = async (answer: boolean | null): Promise<string> => { // a message port is no timer: let it arrive
        says = answer;
        changed();
        vi.useRealTimers();
        await new Promise((r) => setTimeout(r, 30));
        vi.useFakeTimers();
        return copy();
      };
      expect(await said(null)).toBe("saving");
      expect(await said(false)).toBe("not yet");
      expect(await said(null)).toBe("not yet"); // another version came: this one is still not here
      expect(await said(true)).toBe("kept");
      expect(await said(null)).toBe("not yet");
    } finally { vi.useRealTimers(); }
  });
  it("promises to open with no signal only when the whole copy is there", () => {
    expect(COPY_WORDS.kept[0]).toMatch(/^Ready\./);
    for (const s of ["saving", "not yet", "cannot"] as const) expect(COPY_WORDS[s].join(" ")).not.toMatch(/Ready/);
  });
});
