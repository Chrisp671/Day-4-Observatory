// Set up my telescope, walked end to end as its owner would.
//   node scripts/scope.mjs <url> [folder for pictures]
// Every page of both kinds of telescope, on four sizes, by night, by day and
// from a place that is only a guess: nothing is cut off, no type under 18px, no
// button under 48px, red light leaves only red, and Find it opens and returns.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = process.argv[2] ?? "http://127.0.0.1:4173/", out = process.argv[3] ?? "";
const NIGHT = "2026-12-23T03:30:00Z", DAY = "2026-12-22T20:00:00Z";
const HOME = { lat: 32.65, lon: -97.38, tz: "America/Chicago", city: "Fort Worth, Texas, US" };
const SIZES = [[320, 568], [390, 780], [844, 390], [820, 1180]];

async function visit(browser, [width, height], iso, station = HOME) {
  const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, timezoneId: "America/Chicago" });
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => { throw e; });
  if (station) await p.addInitScript((s) => localStorage.setItem("day4-observatory.station", JSON.stringify(s)), station);
  // The real clock, set to another day: a faked one slows WebKit to a crawl.
  await p.addInitScript((from) => {
    const by = from - Date.now(), Real = Date;
    globalThis.Date = class extends Real {
      constructor(...a) { if (a.length === 0) super(Real.now() + by); else super(...a); }
      static now() { return Real.now() + by; }
    };
  }, Date.parse(iso));
  await p.goto(url, { waitUntil: "networkidle" });
  await p.locator("#bar [data-go=scope]").tap();
  return p;
}

async function sound(p, name) {
  if (out) await p.screenshot({ path: `${out}/${name}.png` });
  const bad = await p.evaluate(() => {
    const d = document.getElementById("scope"), bad = [];
    const red = d.classList.contains("red");
    const body = d.querySelector(".fi-body");
    if (body.scrollWidth > body.clientWidth + 1) bad.push("the page runs off its side");
    for (const e of d.querySelectorAll("*")) {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || e.closest("svg")) continue;
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== "");
      const cs = getComputedStyle(e);
      if (own && parseFloat(cs.fontSize) < 18) bad.push(`${cs.fontSize} "${e.textContent}"`);
      if (own && (r.left < -1 || r.right > innerWidth + 1)) bad.push(`cut: "${e.textContent}"`);
      if (e.tagName === "BUTTON" && (r.height < 48 || r.width < 48)) bad.push(`small button "${e.textContent}" ${r.height}`);
      if (red && own) {
        const [R, G, B] = cs.color.match(/[\d.]+/g).map(Number);
        if (G > R * 0.4 || B > R * 0.4) bad.push(`not red: "${e.textContent}" ${cs.color}`);
      }
    }
    return bad;
  });
  assert.deepEqual(bad, [], name);
}

async function walk(p, tag, kind, tilts) {
  const head = () => p.locator("#sc-title").innerText();
  const pages = [];
  await sound(p, `${tag}-kind`);
  await p.locator(`#sc-${kind}`).tap();
  await sound(p, `${tag}-mount`);
  await p.locator(tilts ? "#sc-tilts" : "#sc-flat").tap();
  for (let i = 0; i < 5; i++) {
    pages.push(await head());
    await sound(p, `${tag}-${i + 1}`);
    if (await p.locator("#scope .fi-body").evaluate((b) => { const more = b.scrollHeight - b.clientHeight > 40; b.scrollTop = 1e6; return more; })) await sound(p, `${tag}-${i + 1}b`);
    const last = (await p.locator("#sc-next").innerText()) === "Done";
    await p.locator("#sc-next").tap();
    if (last) break;
  }
  assert.equal(await p.locator("#scope").evaluate((d) => d.open), false);
  return pages;
}

const ENGINES = [["chromium", chromium], ["webkit", webkit]].filter(([n]) => !process.env.ENGINE || n === process.env.ENGINE);
for (const [name, engine] of ENGINES) {
  const browser = await engine.launch();
  try {
    await Promise.all(SIZES.map(async (size) => {
      const p = await visit(browser, size, NIGHT);
      const tag = `${name}-${size.join("x")}`;
      assert.equal(await p.locator("#scope").evaluate((d) => d.classList.contains("red")), true, "opens red in the dark");
      assert.deepEqual(await walk(p, `${tag}-computer`, "computer", true), ["Type these in", "Aim the mount north", "Pick two stars", "Look at these first"]);
      // It remembers, and going back past the first step asks again.
      await p.locator("#bar [data-go=scope]").tap();
      assert.equal(await p.locator("#sc-title").innerText(), "Type these in");
      await p.locator("#sc-red").tap();
      await p.locator("#sc-back").tap();
      assert.deepEqual(await walk(p, `${tag}-hand`, "hand", true), ["Match the finder", "Aim the mount north", "Look at these first"]);
      await p.context().close();
    }));
    console.log(`scope: ${name} both telescopes, every page, four sizes: nothing cut, nothing small, red is only red`);

    const p = await visit(browser, [390, 780], NIGHT);
    await p.locator("#sc-computer").tap();
    await p.locator("#sc-flat").tap();
    const time = () => p.locator("#sc-time").innerText();
    const was = await time();
    await p.waitForTimeout(2200); // it is written once a second, so it may stand almost a second behind
    assert.notEqual(await time(), was, "the clock runs");
    assert.equal(await p.locator("#sc-lon").innerText(), "97° 23′ West");
    await p.locator("#sc-next").tap();
    const star = () => p.locator(".sc-card h3").first().innerText();
    const first = await star();
    await p.locator("#sc-show-0").tap();
    assert.equal(await p.locator("#findit").evaluate((d) => d.open && d.classList.contains("red")), true, "Find it opens, still red");
    assert.match(await p.locator("#fi-title").innerText(), new RegExp(first));
    if (out) await p.screenshot({ path: `${out}/${name}-find.png` });
    await p.locator("#fi-close").tap();
    assert.equal(await p.locator("#scope").evaluate((d) => d.open), true, "and comes back here");
    await p.locator("#sc-hide-0").tap();
    assert.notEqual(await p.locator(".sc-cards").innerText().then((t) => t.includes(first)), true, "a hidden star is replaced");
    await p.locator("#sc-unhide").tap();
    assert.equal(await star(), first);
    await p.context().close();

    const d = await visit(browser, [390, 780], DAY);
    assert.equal(await d.locator("#scope").evaluate((x) => x.classList.contains("red")), false);
    await walk(d, `${name}-day`, "hand", false);
    await d.locator("#bar [data-go=scope]").tap();
    assert.match(await d.locator(".sc-sun").innerText(), /Never point a telescope/);
    await d.locator("#sc-next").tap();
    assert.match(await d.locator(".sc-when").innerText(), /when it gets dark/);
    assert.equal(await d.locator("#scope [id^=sc-show]").count(), 0, "nothing to point at by day");
    await d.context().close();

    // Where the Sun never sets the mount is still set up, and no star is promised.
    const n = await visit(browser, [390, 780], "2026-06-21T12:00:00Z", { lat: 69.65, lon: 18.96, tz: "Europe/Oslo", city: "Tromsø, Norway" });
    await n.locator("#sc-hand").tap();
    await n.locator("#sc-tilts").tap();
    await n.locator("#sc-next").tap();
    assert.match(await n.locator("#scope .fi-body").innerText(), /does not get dark here tonight, so Polaris will not show/);
    assert.equal(await n.locator("#scope :is(.sc-pole, [id^=sc-show])").count(), 0, "no star diagram in the midnight sun");
    await sound(n, `${name}-midnight-sun`);
    await n.context().close();
    const g = await visit(browser, [390, 780], NIGHT, null);
    await g.locator("#sc-computer").tap();
    await g.locator("#sc-flat").tap();
    assert.equal(await g.locator("#sc-time").count(), 0, "no numbers from a guess");
    await sound(g, `${name}-guess`);
    await g.locator("#sc-place").tap();
    await g.locator("#pl-in").fill("Denver");
    await g.locator("#pl-list button").first().tap();
    await g.locator("#sc-lon").waitFor();
    assert.match(await g.locator("#sc-lon").innerText(), /^10[45]° .* West$/);
    await g.context().close();
    console.log(`scope: ${name} the clock runs, Find it and back, a tree in the way, day waits for dark, a guess is asked about and Denver comes back here`);
  } finally { await browser.close(); }
}
