// Look up together, used as two people far apart would.
//   ENGINE=chromium|webkit node scripts/together.mjs <url> [folder for pictures]
// A city is found, both skies are drawn and are not the same, the words that are
// sent are the words on the screen, and no place is in them, kept, or asked of the network.
// A worker that keeps a copy on the device would answer before the network this pretends to be, so none is let in.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const playwright = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = process.argv[2] ?? "http://127.0.0.1:4173/", out = process.argv[3] ?? "";
const NIGHT = "2026-12-22T22:00:00Z", JUNE = "2026-06-20T20:00:00Z";
const HOME = { lat: 32.65, lon: -97.38, tz: "America/Chicago", city: "Fort Worth, Texas, US" };
const OPPOSITE = { lat: 31.95, lon: -64.14, tz: "America/Chicago", city: "At sea" }; // from Perth
const SIZES = [[320, 568], [390, 780], [844, 390], [820, 1180]];

async function visit(browser, { size = [390, 780], iso = NIGHT, station = HOME, share = true, slow = null, held = false } = {}) {
  const c = await browser.newContext({ serviceWorkers: "block", viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true, timezoneId: "America/Chicago" });
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  p.errors = []; p.asked = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  p.on("request", (r) => p.asked.push(r.url()));
  await p.addInitScript(([from, s, can, hold]) => {
    const by = from - Date.now(), Real = Date;
    globalThis.Date = class extends Real {
      constructor(...a) { if (a.length === 0) super(Real.now() + by); else super(...a); }
      static now() { return Real.now() + by; }
    };
    if (s) localStorage.setItem("day4-observatory.station", JSON.stringify(s));
    globalThis.__sent = [];
    if (hold) navigator.geolocation.getCurrentPosition = (yes) => { globalThis.__answer = yes; };
    Object.defineProperty(navigator, "share", { configurable: true, value: can ? async (d) => { globalThis.__sent.push(d); } : undefined });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { globalThis.__sent.push(t); } } });
  }, [Date.parse(iso), station, share, held]);
  await p.goto(url, { waitUntil: "networkidle" });
  await p.locator("#bar [data-go=more]").tap();
  if (size[0] < 700) assert(await p.evaluate(() => { // on a phone, in reach without scrolling, and with its picture
    const b = document.getElementById("pg-together"), bar = document.getElementById("bar").getBoundingClientRect().top;
    return b !== null && b.getBoundingClientRect().top + 48 <= bar && b.querySelector("svg,canvas") !== null;
  }), "Look up together is not there, is out of reach, or has no picture");
  if (held) { // asked where it is, and the sheet closed before the answer
    await p.locator("#pg-place").tap();
    await p.locator("#pl-locate").tap();
    await p.locator("#pl-close").tap();
    await p.waitForFunction(() => globalThis.__answer !== undefined && !document.querySelector("dialog[open]"));
  }
  if (slow) await p.route("**/brightsky.json*", async (r) => { await slow; await r.continue(); });
  await p.locator("#pg-together").tap();
  return p;
}
const text = (p, s) => p.locator(s).innerText();
const flat = (s) => s.replace(/\s+/g, " ").trim();
async function pick(p, query, name) {
  await p.locator("#tg-in").fill(query);
  await p.locator("#tg-list button", { hasText: name }).first().tap();
  await p.waitForSelector("#tg-words");
}
async function sound(p, name) {
  if (out) await p.screenshot({ path: `${out}/${name}.png` });
  assert.deepEqual(await p.evaluate(() => {
    const d = document.getElementById("together"), body = d.querySelector(".fi-body"), bad = [];
    if (body.scrollWidth > body.clientWidth + 1) bad.push("runs off its side");
    const tall = innerHeight <= 640 ? 50 : 60;
    for (const e of d.querySelectorAll("*")) {
      const r = e.getBoundingClientRect();
      if (r.width === 0) continue;
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== "");
      if ((own || e.tagName === "INPUT") && parseFloat(getComputedStyle(e).fontSize) < 18) bad.push(`small type "${e.textContent}"`);
      if (own && (r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline")) bad.push(`cut "${e.textContent}"`);
      if (e.tagName === "BUTTON" && r.height < (e.closest(".fi-head") ? 44 : tall)) bad.push(`small button "${e.textContent}" ${r.height}`);
    }
    const gold = [...d.querySelectorAll("button")].filter((b) => b.getClientRects().length && getComputedStyle(b).backgroundColor === "rgb(240, 179, 16)");
    for (const c of d.querySelectorAll(".tg-pair canvas")) if (Math.abs(c.clientWidth / c.clientHeight - c.width / c.height) > 0.03) bad.push("a squashed Moon");
    if (gold.length > 1) bad.push("more than one main button");
    return bad;
  }), [], name);
}
const done = async (p) => { assert.deepEqual(p.errors, []); await p.context().close(); };

const engine = process.env.ENGINE ?? "chromium", browser = await playwright[engine].launch();
try {
  await Promise.all(SIZES.map(async (size) => {
    const p = await visit(browser, { size }), tag = `${engine}-${size[0]}`;
    await sound(p, `${tag}-who`);
    await pick(p, "Portland", "Oregon");
    await sound(p, `${tag}-both`);
    await p.locator("#tg-next").scrollIntoViewIfNeeded();
    await sound(p, `${tag}-both-end`);
    await done(p);
  }));
  { // the words, and where they go
    const p = await visit(browser), before = p.asked.length;
    await pick(p, "Portland", "Oregon");
    const words = flat(await text(p, "#tg-words"));
    assert.match(words, /^Tonight at \d+:\d\d pm your time, \d+:\d\d pm mine, let's look at the Moon together\. Look .+\. I'll be looking at the same moment\.$/);
    // The clocks on the pictures are the clocks in the words.
    const [mine, theirs] = (await p.locator(".tg-time").allInnerTexts()).map(flat);
    assert(words.includes(`${theirs} your time, ${mine} mine`), `${words} | ${mine} | ${theirs}`);
    const ink = await p.evaluate(() => [...document.querySelectorAll(".tg-pair canvas")].map((c) => {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0, sum = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 40) n++; sum = (sum * 31 + d[i] + d[i + 3]) % 1e9; }
      return [n, sum];
    }));
    assert(ink.every(([n]) => n > 3000), `an empty sky ${JSON.stringify(ink)}`);
    assert.notEqual(ink[0][1], ink[1][1], "one picture used twice: the Moon leans differently over each");
    await p.locator("#tg-send").tap();
    const [sent] = await p.evaluate(() => globalThis.__sent);
    assert.equal(flat(sent.text), words, "what is sent is not what was shown");
    assert.equal(sent.url, new URL(url).origin + new URL(url).pathname);
    assert.doesNotMatch(JSON.stringify(sent), /Fort Worth|Texas|Portland|Oregon|32\.6|45\.5/);
    const kept = await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + location.href);
    assert.doesNotMatch(kept, /Portland|45\.5/, "their city was kept");
    assert.deepEqual(p.asked.slice(before).filter((u) => !/brightsky\.json|\.woff2/.test(u)), [], "something was asked of the network");
    // Clouds: another night, later than this one; and back to choose again.
    await p.locator("#tg-next").tap();
    assert.match(flat(await text(p, "#tg-title")), /^Tomorrow night, /);
    assert.equal(await p.evaluate(() => document.activeElement.id), "tg-title");
    await p.locator("#tg-back").tap();
    assert.equal(await p.locator("#tg-words").count(), 0);
    assert(await p.locator("#tg-list button").count() > 0, "what was typed is gone");
    await p.locator("#tg-in").fill("76109");
    await p.locator("#tg-list button").first().tap();
    assert.doesNotMatch(await text(p, "#tg-words"), /your time/, "one town has one clock");
    await done(p);
  }
  { // the ends of the earth
    const p = await visit(browser, { iso: JUNE });
    await pick(p, "Murmansk", "Murmansk");
    assert.match(await text(p, "#together .fi-body"), /Tonight has no moment that works/);
    await sound(p, `${engine}-later`);
    await done(p);
    const q = await visit(browser, { station: OPPOSITE });
    await pick(q, "Perth", "Western Australia");
    assert.equal(await text(q, "#tg-title"), "Each on your own night");
    await sound(q, `${engine}-never`);
    await done(q);
  }
  { // the stars arrive after the choice is made: the same moment, painted again with them
    let arrive;
    const p = await visit(browser, { iso: "2026-08-12T22:00:00Z", slow: new Promise((r) => { arrive = r; }) });
    await pick(p, "Portland", "Oregon");
    const ink = () => p.evaluate(() => [...document.querySelectorAll(".tg-pair canvas")].map((c) => {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    }));
    const before = await ink(), words = await text(p, "#tg-words");
    arrive();
    await p.waitForTimeout(1200);
    const after = await ink();
    assert(after.length === 2 && after.every((n, i) => n > before[i] + 50), `the stars came and were not painted: ${before} then ${after}, ${await text(p, "#tg-title")}`);
    assert.equal(await text(p, "#tg-words"), words, "the stars arriving changed the moment");
    await done(p);
  }

  { // the phone says where it is after the choice is made: "You" is then the new place, and so are the words
    const p = await visit(browser, { station: { lat: 40.71, lon: -74.01, tz: "America/New_York", city: "New York, New York, US" }, held: true });
    await pick(p, "Portland", "Oregon");
    const before = await text(p, "#tg-words"), mine = await text(p, ".tg-time >> nth=0");
    await p.evaluate(() => globalThis.__answer({ coords: { latitude: 32.65, longitude: -97.38, accuracy: 20 } }));
    await p.waitForFunction((w) => document.getElementById("tg-words").innerText !== w, before);
    const now = flat(await text(p, ".tg-time >> nth=0"));
    assert.notEqual(now, flat(mine), "the old place's clock is still shown as yours");
    assert(flat(await text(p, "#tg-words")).includes(`${now} mine`));
    assert.match(await text(p, "#tg-said"), /location has changed/);
    await done(p);
  }

  { // no share sheet; and no place of one's own
    const s = await visit(browser);
    await pick(s, "Sydney", "New South Wales");
    await sound(s, `${engine}-sydney`);
    await done(s);
    const p = await visit(browser, { share: false });
    await pick(p, "London", "England");
    assert.match(flat(await text(p, "#tg-words")), /^On \w+ at .+ your time \(\w+, .+ for me\)/);
    await p.locator("#tg-send").tap();
    await p.waitForFunction(() => /Copied/.test(document.getElementById("tg-said").textContent));
    await sound(p, `${engine}-copied`);
    await done(p);
    const q = await visit(browser, { station: null });
    await sound(q, `${engine}-guess`);
    await q.locator("#tg-place").tap();
    await q.locator("#pl-in").fill("Fort Worth");
    await q.locator("#pl-list button").first().tap();
    assert(await q.locator("#together").evaluate((d) => d.open), "choosing a place did not come back");
    assert.equal(await q.locator("#tg-place").count(), 0);
    await done(q);
  }
  console.log(`${engine}: look up together holds`);
} finally { await browser.close(); }
