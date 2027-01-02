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

/** The worker itself, with a store to look into. `ask` is a page asking: what it is told, and how often pages had been taken charge of by then. */
function onePhone(fetch: () => Promise<Response>, keeps = true) {
  const root = "https://x.test/app/", heard: Record<string, (e: unknown) => void> = {}, kept = new Map<string, Response>();
  const url = (r: string | { url: string }): string => (typeof r === "string" ? r : r.url);
  const store = { keys: async () => [...kept.keys()].map((u) => ({ url: u })), match: async (r: string) => kept.get(url(r))?.clone(),
    put: async (r: string, body: Response) => { if (keeps || !url(r).includes("?")) kept.set(url(r), body); } };
  let claims = 0;
  const self = { registration: { scope: root }, clients: { claim: async () => { claims++; } }, addEventListener: (type: string, f: (e: unknown) => void) => { heard[type] = f; } };
  new Function("self", "caches", "fetch", worker("new", { "index.html": "n" }))(self, { open: async () => store }, fetch);
  const ask = async (build: string): Promise<unknown> => {
    let said: unknown, all: Promise<unknown> = Promise.resolve();
    heard.message!({ data: { build }, source: { id: "tab" }, ports: [{ postMessage: (m: unknown) => { said = [m, claims]; } }], waitUntil: (p: Promise<unknown>) => { all = p; } });
    await all;
    return said;
  };
  return { root, kept, ask };
}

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
  it("takes charge of a page before telling it that it is ready, whichever version the page is", async () => {
    const { root, kept, ask } = onePhone(async () => { throw new TypeError("no signal"); });
    expect(await ask("old")).toEqual([null, 0]); // never saved here
    kept.set(`${root}version/old`, new Response(JSON.stringify({ "index.html": "o" })));
    expect(await ask("old")).toEqual([false, 0]); // some of it is gone
    kept.set(`${root}index.html?o`, new Response("old"));
    expect(await ask("old")).toEqual([true, 1]); // a page loaded past the worker is in no one's charge until now
    expect(await ask("new")).toEqual([false, 1]);
    kept.set(`${root}index.html?n`, new Response("new"));
    expect(await ask("new")).toEqual([true, 2]);
  });
  it("looks for what it has put away, for a private window can take a file and not keep it", async () => {
    const page = async (): Promise<Response> => new Response("new");
    expect(await onePhone(page).ask("new")).toEqual([true, 1]);
    const lost = onePhone(page, false);
    expect(await lost.ask("new")).toEqual([false, 0]);
    expect([...lost.kept.keys()].filter((u) => u.includes("/version/"))).toEqual([]);
  });
  it("never goes on saying it is saving when nothing is being saved", async () => {
    vi.useFakeTimers();
    try {
      let says: boolean | null = null, changed = (): void => {};
      const worker = { postMessage: (_: unknown, [port]: MessagePort[]) => port!.postMessage(says) };
      const workers = { controller: worker, getRegistration: async () => ({ active: worker }), register: async () => ({}),
        addEventListener: (_: string, f: () => void) => { changed = f; } };
      const win = { navigator: { serviceWorker: workers, onLine: true }, document: { readyState: "complete", querySelector: () => null, addEventListener: () => {} }, addEventListener: () => {}, setTimeout, clearTimeout };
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
  describe("when the signal goes part way", () => {
    /** A browser, by hand: each try is a worker that is told how it ends. `old` is a worker from an earlier version. */
    const stand = async (old = false, refuse: boolean | string = false) => {
      let calls = 0;
      const tries: (EventTarget & { state: string; postMessage: unknown })[] = [], win = new EventTarget(), doc = new EventTarget(), asked: unknown[] = [];
      const by = { answer: old ? null : true as boolean | null, refuse, none: false };
      const worker = { postMessage: (m: unknown, [port]: MessagePort[]) => { asked.push(m); port!.postMessage(by.answer); } };
      const workers = { controller: null, addEventListener: () => {},
        getRegistration: async () => (old ? { active: worker } : undefined),
        register: async () => {
          calls++;
          if (by.none) return { installing: null }; // nothing newer: the worker that is here looks to its own copy
          const last = tries.at(-1);
          if (last?.state === "installing") return { installing: last }; // a browser gives the one on its way, not another
          const installing = Object.assign(new EventTarget(), worker, { state: "installing" });
          tries.push(installing);
          if (by.refuse) { installing.state = "redundant"; await Promise.resolve(); throw typeof by.refuse === "string" ? new DOMException("no", by.refuse) : new TypeError("no signal"); }
          return { installing };
        } };
      Object.assign(win, { navigator: { serviceWorker: workers, onLine: true }, document: Object.assign(doc, { readyState: "complete", visibilityState: "visible", querySelector: () => null }), setTimeout, clearTimeout });
      const copy = keepCopy(win as unknown as Window & typeof globalThis, () => {});
      const rest = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
      await rest();
      return { calls: () => calls, tries, asked, by, copy, rest, online: () => win.dispatchEvent(new Event("online")), seen: () => doc.dispatchEvent(new Event("visibilitychange")),
        end: async (state: string) => { const t = tries.at(-1)!; t.state = state; t.dispatchEvent(new Event("statechange")); await rest(); } };
    };
    beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
    afterEach(() => { vi.useRealTimers(); });

    it("says so at once, and carries on when the signal or the app is back", async () => {
      for (const back of ["online", "seen"] as const) {
        const s = await stand();
        expect([s.tries.length, s.copy()]).toEqual([1, "saving"]);
        await s.end("redundant");
        expect([s.tries.length, s.copy()]).toEqual([1, "not yet"]);
        s[back](); s[back](); await s.rest();
        expect([s.tries.length, s.calls()]).toEqual([2, 2]); // one try at a time
        await s.end("activating"); // and WebKit may leave it there
        expect(s.copy()).toBe("kept");
        s[back](); await s.rest(1_000_000);
        expect(s.tries).toHaveLength(2); // and no more once it is here
        expect(s.asked).toHaveLength(1);
      }
    });
    it("does not miss a signal that is back before the browser gives up, on the first try or a later one", async () => {
      const s = await stand();
      for (const n of [2, 3]) { s.online(); await s.rest(); await s.end("redundant"); expect(s.tries).toHaveLength(n); }
      await s.end("redundant");
      expect(s.tries).toHaveLength(3); // once for each time it comes back
      const r = await stand();
      await r.end("redundant");
      r.by.refuse = true; r.online(); r.online(); await r.rest();
      expect(r.tries).toHaveLength(3); // refused outright, and back meanwhile
    });
    it("tries again by itself when nothing says the signal is back, and not for ever", async () => {
      const s = await stand();
      await s.end("redundant");
      await s.rest(9_000); expect(s.tries).toHaveLength(1);
      await s.rest(1_000); expect(s.tries).toHaveLength(2);
      for (let i = 0; i < 9; i++) { await s.end("redundant"); await s.rest(240_000); }
      expect(s.tries).toHaveLength(6);
      s.seen(); await s.rest();
      expect(s.tries).toHaveLength(7);
      await s.end("redundant"); await s.rest(10_000);
      expect(s.tries).toHaveLength(8); // and as patient as at first
    });
    it("keeps trying when the worker is here and some of its copy is not", async () => {
      const s = await stand(true);
      await s.end("activated");
      s.by.none = true; s.by.answer = false;
      s.online(); await s.rest();
      const from = s.calls();
      for (let i = 0; i < 9; i++) await s.rest(240_000); // each answer that comes late must not use up a try
      expect(s.calls() - from).toBe(5);
      s.online(); s.online(); await s.rest(); // back again while it is trying: that counts as well
      expect(s.calls() - from).toBe(7);
      s.by.answer = true; await s.rest(10_000);
      expect(s.copy()).toBe("kept");
    });
    it("says a browser cannot only when it is the browser that refuses", async () => {
      expect((await stand(false, true)).copy()).toBe("not yet");
      expect((await stand(false, "SecurityError")).copy()).toBe("cannot");
    });
    it("is as plain about a newer version that did not come, and leaves a copy that is here alone", async () => {
      const s = await stand(true); // the page is newer than the worker, which has no copy of it
      expect(s.copy()).toBe("saving");
      await s.end("redundant");
      expect(s.copy()).toBe("not yet");
      await s.rest(10_000);
      expect(s.tries).toHaveLength(2);
      s.by.answer = true; await s.end("activated");
      expect(s.copy()).toBe("kept"); // nothing else tells a page that no worker is in charge of
      const u = await stand(true, true); // or could not even be asked for
      expect(u.copy()).toBe("not yet");
      const t = await stand(true);
      t.by.answer = true; t.online(); await t.rest(); await t.end("redundant"); await t.rest();
      expect(t.copy()).toBe("kept");
      await t.end("redundant"); await t.rest(1_000_000);
      expect([t.copy(), t.tries.length]).toEqual(["kept", 2]);
    });
  });
  it("tells people to wait until it is saved, for an app closed early is not", () => {
    expect(COPY_WORDS.kept.join(" ")).toMatch(/Home Screen.*open it from there.*wait until this page says Ready/);
    expect(COPY_WORDS["not yet"].join(" ")).toMatch(/wait until this page says it is saved/);
  });
  it("promises to open with no signal only when the whole copy is there", () => {
    expect(COPY_WORDS.kept[0]).toMatch(/^Ready\./);
    for (const s of ["saving", "not yet", "cannot"] as const) expect(COPY_WORDS[s].join(" ")).not.toMatch(/Ready/);
  });
});
