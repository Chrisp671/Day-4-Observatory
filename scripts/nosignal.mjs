// The app with no signal (DEC-096), as someone driving out to a dark place meets it.
//   ENGINE=chromium|webkit node scripts/nosignal.mjs <built folder> [folder for pictures]
// It serves the build itself, so the signal can be good, gone, or a single bar
// that never answers, and so a newer version can come out in the middle.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { extname, join } from "node:path";
import assert from "node:assert/strict";
const playwright = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const dist = process.argv[2] ?? "web/dist", out = process.argv[3] ?? "", MOUNT = "/Day-4-Observatory/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain", ".webmanifest": "application/manifest+json" };
const net = { signal: "good", version: 1, stuck: null, lost: null, spoilt: null, slow: null, asked: [], hung: [] };
// The browser looks for a new worker by itself, and that request, like one file made to stick, ends when
// the signal comes back. The page's own are left hanging: the worker has to let go of those.
const signalBack = () => { net.signal = "good"; for (const s of net.hung.splice(0)) s.destroy(); };
const first = await readFile(join(dist, "index.html"), "utf8"), script = /assets\/index-[\w-]+\.js/.exec(first)[0];
// Version 5 changes the page and none of its code; version 6 changes one star chart and nothing else.
const code = (v) => (v === 1 ? script : script.replace(".js", `-v${v >= 5 ? 4 : v}.js`));
const build = /name="day4-build" content="(\w+)"/.exec(first)?.[1] ?? "none", name = (v) => (v === 1 ? build : `${build}v${v}`);
const CHART = "charts/Ori.json", ori = await readFile(join(dist, CHART), "utf8"), chart = (v) => (v >= 6 ? `${ori} ` : ori);
const page = (v) => (v === 1 ? first : first.replace(script, code(v)).replace("<html ", `<html data-version="${v}" `).replaceAll(build, name(v)));
const hash = (s) => createHash("sha256").update(s).digest("base64");
async function body(path) {
  const v = net.version;
  if (path === "" || path === "index.html") return page(v);
  if (path === code(v)) return readFile(join(dist, script));
  if (path === "sw.js") return (await readFile(join(dist, path), "utf8")).replace(script, code(v)).replace(hash(first), hash(page(v))).replace(hash(ori), hash(chart(v))).replace(`BUILD = "${build}"`, `BUILD = "${name(v)}"`);
  if (path === CHART) return chart(v);
  if (path === net.spoilt) return "[]";
  if (path === "zips/zips.txt") await net.slow;
  return readFile(join(dist, path));
}
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname).slice(MOUNT.length);
  net.asked.push(path);
  if (net.signal === "none") return void req.socket.destroy();
  if (net.signal === "one bar" || path === net.stuck) { if (path === "sw.js" || path === net.stuck) net.hung.push(req.socket); return; } // never answered
  if (path === net.lost) return void res.writeHead(503).end();
  try {
    const b = await body(path);
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/html", "cache-control": "no-cache" }).end(b);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const url = `http://127.0.0.1:${server.address().port}${MOUNT}`;
const engine = process.env.ENGINE ?? "chromium", browser = await playwright[engine].launch();

/** A private window, or with a folder the browser as people mostly have it, which keeps things on disk. */
async function person(folder) {
  const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, timezoneId: "America/Chicago" };
  const c = await (folder ? playwright[engine].launchPersistentContext(folder, phone) : browser.newContext(phone));
  c.elsewhere = [];
  c.on("request", (r) => { if (!r.url().startsWith(url)) c.elsewhere.push(r.url()); });
  await c.addInitScript(() => localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 32.65, lon: -97.38, tz: "America/Chicago", city: "Fort Worth, Texas, US" })));
  return c;
}
async function visit(c) {
  const p = await c.newPage(), from = Date.now();
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  await p.goto(url, { waitUntil: "commit", timeout: 20000 });
  await p.locator("#bar [data-go=more]").waitFor({ timeout: 10000 });
  await p.waitForFunction(() => document.querySelector("#home")?.innerText.trim().length > 40, null, { timeout: 10000 });
  p.took = Date.now() - from;
  p.version = Number(await p.evaluate(() => document.documentElement.dataset.version ?? "1"));
  return p;
}
const p0 = async (c) => { const p = await visit(c); await words(p, "Ready."); return p; };
const words = async (p, want, timeout = 40000) => {
  await p.locator("#bar [data-go=more]").tap();
  await p.waitForFunction((w) => document.getElementById("pg-copy")?.innerText.includes(w), want, { timeout }).catch(async () => {
    assert.fail(`it does not say “${want}”: ${await p.evaluate(() => document.getElementById("pg-copy")?.innerText ?? "nothing at all")}`);
  });
};
const store = (p) => p.evaluate(async () => {
  const out = {};
  // Files only: the notes beside them have no hash.
  for (const n of await caches.keys()) out[n] = (await (await caches.open(n)).keys()).filter((r) => n !== "day4-observatory" || r.url.includes("?")).length;
  return out;
});
const updated = async (p, v) => { // the worker of this version is the one in charge, and has finished clearing up
  for (let i = 0; i < 100; i++) {
    if (await p.evaluate(async (name) => (await caches.keys()).length > 0
      && (await (await caches.open("day4-observatory")).keys()).some((r) => r.url.endsWith(`version/${name}`)) && await navigator.serviceWorker.getRegistration().then((r) => r.installing === null && r.waiting === null && r.active?.state === "activated"), name(v))) return;
    await p.waitForTimeout(100);
  }
  assert.fail(`version ${v} was never saved`);
};
/** What is fetched only when it is looked at: pictures, a star chart, ZIP codes and cities. */
async function walk(p) {
  await p.locator("#bar [data-go=planets]").tap();
  await p.waitForFunction(() => { const all = [...document.querySelectorAll("#page img")]; all.forEach((i) => { i.loading = "eager"; }); return all.length > 0 && all.every((i) => i.naturalWidth > 0); }, null, { timeout: 8000 });
  await p.locator("#bar [data-go=stars]").tap();
  await p.locator("#pg-all").tap();
  assert(await p.evaluate(async () => (await fetch("charts/Ori.json")).ok), "a star chart is missing");
  await p.locator("#bar [data-go=more]").tap();
  await p.locator("#pg-place").tap();
  for (const [typed, found] of [["76109", /76109|Fort Worth/], ["Kraków", /Krak/]]) {
    await p.locator("#pl-in").fill(typed);
    await p.waitForFunction(([s]) => new RegExp(s).test(document.querySelector("dialog[open]").innerText), [found.source], { timeout: 8000 });
  }
  await p.locator("#pl-close").tap();
}
const done = (s) => console.log(`${engine}: ${s}`);
try {
  const c = await person();
  // At home, where the signal is good.
  let p = await visit(c);
  await p.evaluate(async () => { await (await caches.open("someone-elses")).put("/other", new Response("x")); });
  await words(p, "Ready.");
  const whole = (await store(p))["day4-observatory"];
  assert(whole > 100, `only ${whole} files were saved`);
  assert.deepEqual(c.elsewhere, [], "another company was asked for something");
  for (const size of out ? [[320, 568], [390, 780], [820, 1180]] : []) {
    await p.setViewportSize({ width: size[0], height: size[1] });
    await p.locator("#pg-copy").scrollIntoViewIfNeeded();
    await p.locator("#page").screenshot({ path: `${out}/copy-${engine}-${size[0]}.png` });
  }
  done("the first visit saves the app, and says so");

  // Carried out of range with the app still open, before it has ever been opened twice.
  net.signal = "none";
  await walk(p);
  assert.deepEqual(p.errors, []);
  await p.close();
  done("the page that was open when it was saved goes on working");

  // Out in the dark: nothing at all.
  net.signal = "none"; net.asked = [];
  p = await visit(c);
  assert(await p.evaluate(async () => (await Promise.all(["700 21px Cormorant", "italic 500 18px Cormorant", "600 16px Cinzel", "400 16px 'IBM Plex Mono'"].map((f) => document.fonts.load(f)))).every((f) => f.length > 0 && f.every((x) => x.status === "loaded"))), "the lettering did not come");
  if (out) await p.screenshot({ path: `${out}/none-${engine}.png` });
  await walk(p);
  await words(p, "Ready.");
  assert.deepEqual(p.errors, []);
  await p.close();
  done("with no signal it opens, with its lettering, stars, pictures, ZIP codes and cities");

  // One bar, which is worse than none: every request hangs.
  net.signal = "one bar";
  p = await visit(c);
  assert(p.took < 8000, `one bar kept them waiting ${p.took} ms`);
  await p.close();
  done(`with one bar it opens anyway, in ${(p.took / 1000).toFixed(1)} s`);

  // Home again, and there is a newer version.
  signalBack(); net.version = 2; net.asked = [];
  p = await visit(c);
  assert.equal(p.version, 2, "a newer version was not shown on the first visit after it came out");
  await updated(p, 2);
  await words(p, "Ready.");
  await p.waitForFunction(async (n) => (await (await caches.open("day4-observatory")).keys()).filter((r) => r.url.includes("?")).length === n, whole, { timeout: 8000 });
  assert.deepEqual(net.asked.filter((a) => /zips|planets|icon-192/.test(a)), [], "what had not changed was fetched again");
  assert.equal((await store(p))["someone-elses"], 1, "another project's files were touched");
  await p.close();
  net.signal = "none";
  p = await visit(c);
  assert.equal(p.version, 2);
  await p.close();
  done("a new version shows at once, replaces the old copy, and fetches only what changed");

  // A newer page whose code never arrives must not leave a blank screen.
  net.signal = "good"; net.version = 3; net.stuck = code(3);
  p = await visit(c);
  assert.equal(p.version, 2, "a page was shown without its code");
  await p.close();
  net.stuck = null; signalBack();
  done("half of a new version is never shown");

  // A newer page is here but its copy is not: the older copy may not answer for it.
  for (const v of [4, 5]) {
    net.version = v; net.stuck = "sw.js";
    p = await visit(c);
    assert.equal(p.version, v);
    await p.locator("#bar [data-go=more]").tap();
    await p.waitForTimeout(3000);
    assert(!(await p.evaluate(async () => (await (await caches.open("day4-observatory")).keys()).map((r) => r.url).join())).includes(encodeURIComponent(hash(page(v)))), `version ${v} was not meant to be saved yet`);
    assert.doesNotMatch(await p.locator("#pg-copy").innerText(), /Ready/, `version ${v} was called ready before it was saved`);
    // Its files are the web's, not the older copy's, even after the browser has stopped and restarted the idle worker.
    if (engine === "chromium") {
      const inspector = await c.newCDPSession(p);
      await inspector.send("ServiceWorker.enable");
      await inspector.send("ServiceWorker.stopAllWorkers");
    }
    net.asked = [];
    await p.evaluate(() => fetch("charts/Ori.json"));
    assert(net.asked.includes("charts/Ori.json"), "a newer page was given a file from the older copy");
    await p.close();
    net.stuck = null; signalBack();
    p = await visit(c);
    await words(p, "Ready.");
    net.signal = "none";
    await walk(p);
    await p.close();
    net.signal = "good";
  }
  done("a new version is called ready only once it is saved itself");

  // Two tabs: the first is left open while a new version comes in the second. Each keeps its own files.
  const original = await p0(c), said = () => original.evaluate(() => document.getElementById("pg-copy").innerText);
  const oriIn = (tab) => tab.evaluate(async (path) => (await (await fetch(path)).text()), CHART);
  net.version = 6;
  p = await visit(c);
  assert.equal(p.version, 6);
  await updated(p, 6);
  await words(p, "Ready.");
  net.signal = "none";
  assert(await oriIn(p) === chart(6), "the new page was given the old chart");
  assert(await oriIn(original) === chart(5), "the page left open was given the new version's chart");
  await walk(original);
  assert.match(await said(), /Ready\./, "the page left open is no longer ready");
  assert.deepEqual(original.errors, []);
  // A file of its own version is cleared: it says so.
  await original.evaluate(async (h) => { const s = await caches.open("day4-observatory"); for (const r of await s.keys()) if (r.url.endsWith(h)) await s.delete(r); }, encodeURIComponent(hash(chart(5))));
  await original.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));
  await original.waitForFunction(() => /Not saved yet/.test(document.getElementById("pg-copy").innerText), null, { timeout: 8000 });
  // Asked for again with a signal, the web has only the newer one: that is refused, not passed off as this page's.
  net.signal = "good";
  assert.equal(await original.evaluate((path) => fetch(path).then((r) => r.text(), () => "refused"), CHART), "refused", "a missing file was filled from another version");
  // The page of the version now on the web gets its own back, and it is kept again.
  await p.evaluate(async (h) => { const s = await caches.open("day4-observatory"); for (const r of await s.keys()) if (r.url.endsWith(h)) await s.delete(r); }, encodeURIComponent(hash(chart(6))));
  assert(await oriIn(p) === chart(6), "a missing file was not fetched again");
  net.signal = "none";
  assert(await oriIn(p) === chart(6), "a file fetched again was not kept");
  await original.close();
  await p.close();
  net.signal = "good";
  done("a page left open through an update keeps its own version, and the new one has its own");

  // With no page left on them, the old versions go at the next update.
  net.version = 7;
  p = await c.newPage();
  await p.goto(`${url}icon.svg`); // the app's own site, and not the app
  await p.evaluate(async () => { // as if an hour had passed
    const s = await caches.open("day4-observatory");
    for (const r of await s.keys()) if (r.url.includes("/page/")) await s.put(r, new Response(JSON.stringify([(await (await s.match(r)).json())[0], Date.now() - 3_600_000])));
  });
  await p.close();
  p = await visit(c);
  await updated(p, 7);
  await words(p, "Ready.");
  await p.waitForFunction(async (n) => (await (await caches.open("day4-observatory")).keys()).filter((r) => r.url.includes("?")).length === n, whole, { timeout: 8000 });
  assert.equal(await p.evaluate(async () => (await (await caches.open("day4-observatory")).keys()).filter((r) => r.url.includes("/version/")).length), 1, "the old versions were not cleared away");
  await p.close();
  done("old versions are cleared away once no page is running them");

  // The phone cleared something.
  p = await visit(c);
  await p.evaluate(async () => { const s = await caches.open("day4-observatory"); for (const r of await s.keys()) if (/zips|brightsky/.test(r.url)) await s.delete(r); });
  await p.close();
  p = await visit(c);
  await words(p, "Ready.");
  assert.equal(await p.evaluate(async () => (await (await caches.open("day4-observatory")).keys()).filter((r) => /zips\.txt|brightsky/.test(r.url)).length), 2, "what was cleared was not put back");
  await c.close();
  done("what a phone clears is put back");

  // The words change while someone is in the middle of something, and disturb none of it.
  let arrive;
  net.version = 1; net.slow = new Promise((go) => { arrive = go; });
  const busy = await person();
  await busy.addInitScript(() => localStorage.setItem("day4.nights", JSON.stringify([{ day: "2026-12-22", seen: ["the Moon"] }])));
  p = await visit(busy);
  await words(p, "Saving the app");
  const forget = p.locator("#pg-forget");
  await forget.scrollIntoViewIfNeeded();
  await forget.tap();
  const place = await forget.boundingBox();
  arrive();
  await p.waitForFunction(() => document.getElementById("pg-copy").innerText.includes("Ready."), null, { timeout: 40000 }); // and nothing pressed
  assert.equal(await forget.innerText(), "Tap again to forget them all", "the first of two taps was lost when the words changed");
  assert.deepEqual(await forget.boundingBox(), place, "the button moved from under the finger");
  await busy.close();
  net.slow = null;
  done("the words change without disturbing the rest of the page");

  // The first save is cut short by one file, and the page is left open: it finishes by itself. In a private
  // window WebKit then keeps nothing more, whatever it says; there it is enough that no one is told Ready.
  const folder = await mkdtemp(join(tmpdir(), "day4-")), cut = [await person(folder), await person()];
  net.lost = "sky/brightsky.json"; net.asked = [];
  const open = await Promise.all(cut.map(visit));
  for (const q of open) { await words(q, "Not saved yet"); await q.evaluate(() => { window.same = true; }); }
  net.lost = null;
  const [onDisk, inPrivate] = await Promise.all(open.map(async (q) => {
    const ready = await q.waitForFunction(() => document.getElementById("pg-copy").innerText.includes("Ready."), null, { timeout: 20000 }).then(() => true, () => false); // and nothing pressed
    assert(await q.evaluate(() => window.same), "it was loaded again");
    const n = (await store(q))["day4-observatory"];
    assert(!ready || n === whole, `it says ready with ${n} files of ${whole}`);
    return ready;
  }));
  assert(onDisk, "it did not finish by itself");
  assert(inPrivate || engine === "webkit", "it did not finish by itself in a private window");
  assert(net.asked.length < 3.2 * whole, `${net.asked.length} files were fetched for two people`);
  await cut[1].close();
  await open[0].close();
  net.signal = "none";
  p = await visit(cut[0]);
  await walk(p);
  await cut[0].close();
  await rm(folder, { recursive: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); // the browser may not have let go of it yet
  net.signal = "good";
  done(`a first save cut short finishes by itself, and then it opens with no signal${inPrivate ? "" : "; a private window is not told it is ready"}`);

  // A file that is not the one the build made is refused, and nothing is promised.
  net.version = 1; net.spoilt = "sky/brightsky.json";
  const d = await person();
  p = await visit(d);
  await p.waitForTimeout(4000);
  await p.locator("#bar [data-go=more]").tap();
  assert.doesNotMatch(await p.locator("#pg-copy").innerText(), /Ready/, "a damaged copy was called ready");
  await d.close();
  done("a damaged file is refused");
  console.log(`${engine}: all good`);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
