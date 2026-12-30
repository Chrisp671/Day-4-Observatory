import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { COPY_WORDS } from "../src/app/offline";
import { filesToKeep, worker } from "./plugin";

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
  it("is a script with its list in front", () => {
    expect(worker({ "index.html": "abc" })).toMatch(/^const FILES = \{\n "index\.html": "abc"\n\};\n\/\//);
    expect(() => new Function("self", worker({}))({ addEventListener: () => {} })).not.toThrow();
  });
  it("promises to open with no signal only when the whole copy is there", () => {
    expect(COPY_WORDS.kept[0]).toMatch(/^Ready\./);
    for (const s of ["saving", "not yet", "cannot"] as const) expect(COPY_WORDS[s].join(" ")).not.toMatch(/Ready/);
  });
});
