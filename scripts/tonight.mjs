// Drive "Begin tonight" (DEC-073) from its button to its last screen, in
// Chromium and in WebKit:
//   1. every screen of the walk at four sizes, by night and in red: nothing
//      clipped, nothing sideways, text and targets over the floors, and no
//      blue or white pixel anywhere in red mode, focus ring included;
//   2. the finder: a phone that only follows the words must arrive at "Look
//      here"; refusal, no compass and silence each say so and keep the words;
//   3. sensors stop on leaving, on closing and when the page is hidden;
//   4. read aloud is off until asked for, and is cancelled by every step,
//      by hiding and by closing;
//   5. by day the walk can be looked through but the finder is not offered,
//      and where there is no dark at all it says so and offers only Close;
//   6. a guessed place says it is a guess and leads to the location editor.
//
// The compass and the voice are stand-ins: a desktop browser has neither. Only
// a real iPhone and a real Android phone can prove the pointing itself.
//
// usage: node scripts/tonight.mjs [http://127.0.0.1:4173/] [folder for screenshots]
// Uses the review pipeline's pinned Playwright (npm ci --prefix scripts/review).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const playwright = createRequire(new URL("./review/package.json", import.meta.url))("playwright");

const target = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(["localhost", "127.0.0.1"].includes(target.hostname) && target.protocol === "http:", "drive a local preview only");
const shots = process.argv[3];
if (shots) mkdirSync(shots, { recursive: true });

/** 7:37 pm on 3 December 2026 in New York, and noon the same day. */
const DARK = "2026-12-04T00:37:00.000Z";
const NOON = "2026-12-03T17:00:00.000Z";
/** Midsummer in the far north of Norway: the Sun does not set. */
const NO_NIGHT = "2026-06-21T22:00:00.000Z";
const HERE = { lat: 40, lon: -74 };
const NORTH = { lat: 71, lon: 25.8 };
const SIZES = [[320, 568], [390, 844], [820, 1180], [844, 390]];

/** Runs before the page: a recorded voice, a held compass, counted listeners. */
function standIns({ station, sensor }) {
  localStorage.clear();
  if (station) localStorage.setItem("day4-observatory.station", JSON.stringify(station));
  const voice = window.__voice = { said: [], cancels: 0, queue: 0 };
  Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: class { constructor(t) { this.text = t; } } });
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { voice.said.push(u.text); voice.queue++; },
    cancel() { voice.cancels++; voice.queue = 0; },
  } });
  let Sensor;
  if (sensor !== "none") {
    Sensor = class extends Event {};
    if (sensor === "denied" || sensor === "granted") Sensor.requestPermission = async () => sensor;
  }
  Object.defineProperty(window, "DeviceOrientationEvent", { configurable: true, value: Sensor });
  const live = window.__sensors = new Set();
  const add = window.addEventListener.bind(window), remove = window.removeEventListener.bind(window);
  window.addEventListener = (type, ...rest) => { if (/^deviceorientation/.test(type)) live.add(type); add(type, ...rest); };
  window.removeEventListener = (type, ...rest) => { if (/^deviceorientation/.test(type)) live.delete(type); remove(type, ...rest); };
  // Desktop Chromium sends one empty reading of its own; only ours may speak.
  for (const type of ["deviceorientation", "deviceorientationabsolute"]) {
    add(type, (e) => { if (e.isTrusted) e.stopImmediatePropagation(); });
  }
  // A phone held upright, its back toward (az, alt), for a third of a second.
  window.__hold = async (az, alt) => {
    for (let i = 0; i < 10; i++) {
      const e = new Event("deviceorientationabsolute");
      Object.assign(e, { alpha: ((-az % 360) + 360) % 360, beta: 90 + alt, gamma: 0, absolute: true });
      window.dispatchEvent(e);
      await new Promise((r) => setTimeout(r, 40));
    }
  };
  window.__hidden = (hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  };
}

async function open(browser, { size = [390, 844], at = DARK, station = HERE, sensor = "plain", motion = "reduce" } = {}) {
  const context = await browser.newContext({
    viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true,
    locale: "en-US", timezoneId: "America/New_York", reducedMotion: motion, serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.clock.setFixedTime(new Date(at));
  await page.addInitScript(standIns, { station, sensor });
  await page.goto(target.href, { waitUntil: "load" });
  await page.locator("#tonight-begin").click();
  await page.locator("#experience[open]").waitFor();
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const done = async (page) => {
  assert.deepEqual(page.errors, [], page.errors.join("\n"));
  await page.context().close();
};
const text = (page, sel) => page.locator(sel).innerText();
const settle = (page) => page.evaluate(() => new Promise((r) => setTimeout(r, 120)));
const sensors = (page) => page.evaluate(() => window.__sensors.size);
const voice = (page) => page.evaluate(() => ({ ...window.__voice }));

/** What must be true of every screen at every size. */
async function fits(page, where) {
  const wrong = await page.evaluate(() => {
    const out = [];
    const dialog = document.getElementById("experience");
    const stage = dialog.querySelector(".exp-stage");
    const box = dialog.getBoundingClientRect();
    if (Math.abs(box.width - innerWidth) > 1 || Math.abs(box.height - innerHeight) > 1) out.push(`dialog is ${box.width}x${box.height}`);
    if (stage.scrollWidth > stage.clientWidth) out.push(`stage scrolls sideways ${stage.scrollWidth} > ${stage.clientWidth}`);
    for (const e of dialog.querySelectorAll("button, h2, h3, p, cite")) {
      if (e.closest(".exp-status") || e.getClientRects().length === 0) continue;
      const r = e.getBoundingClientRect(), name = `${e.tagName}.${e.className} "${e.textContent.slice(0, 30)}"`;
      if (e.textContent === "") continue;
      if (r.left < -0.5 || r.right > innerWidth + 0.5) out.push(`${name} leaves the screen: ${r.left}..${r.right}`);
      if (e.scrollWidth > e.clientWidth + 1 && e.tagName !== "CITE") out.push(`${name} is cut: ${e.scrollWidth} > ${e.clientWidth}`);
      const px = parseFloat(getComputedStyle(e).fontSize);
      const label = e.matches(".exp-caption, .exp-count, cite");
      if (px < (label ? 14 : 18)) out.push(`${name} is ${px}px`);
      if (e.tagName === "BUTTON") {
        if (r.width < 48 || r.height < 48) out.push(`${name} is ${r.width}x${r.height}`);
        if (!stage.contains(e) && (r.top < 0 || r.bottom > innerHeight + 0.5)) out.push(`${name} is off the screen`);
      }
    }
    // The words and the way on may never lie over each other.
    const nav = dialog.querySelector(".exp-nav").getBoundingClientRect(), s = stage.getBoundingClientRect();
    if (s.bottom > nav.top + 0.5) out.push("the stage runs under the buttons");
    if (s.height < 180) out.push(`only ${s.height}px left for the words`);
    // What lies below the fold is announced by a button, never left to a guess.
    const under = stage.scrollHeight - stage.clientHeight - stage.scrollTop > 16;
    if (under !== !document.getElementById("exp-more").hidden) out.push(`"More below" is wrong: ${under} words below`);
    // Everything can be scrolled to, at both ends.
    const first = stage.firstElementChild.getBoundingClientRect(), last = stage.lastElementChild.getBoundingClientRect();
    if (first.top + stage.scrollTop < s.top - 1) out.push("the top of the words cannot be reached");
    if (last.bottom + stage.scrollTop - s.top > stage.scrollHeight + 1) out.push("the end of the words cannot be reached");
    return out;
  });
  assert.deepEqual(wrong, [], `${where}:\n  ${wrong.join("\n  ")}`);
}

/** Read the screenshot itself: red mode may light nothing but red. */
async function onlyRed(page, where) {
  const png = (await page.screenshot()).toString("base64");
  const worst = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let bad = 0, sample = "", lit = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] > 120) lit++;
      if (Math.max(d[i + 1], d[i + 2]) > d[i] * 0.42 + 8) {
        bad++;
        sample ||= `rgb(${d[i]},${d[i + 1]},${d[i + 2]}) at ${(i / 4) % c.width},${Math.floor(i / 4 / c.width)}`;
      }
    }
    return { bad, sample, lit };
  }, png);
  assert.equal(worst.bad, 0, `${where}: ${worst.bad} pixels in red mode are not red, first ${worst.sample}`);
  assert(worst.lit > 500, `${where}: red mode shows almost nothing`);
}

for (const engine of ["chromium", "webkit"]) {
  const browser = await playwright[engine].launch({
    // Desktop text smoothing lights single subpixels; phones do not use it, and
    // it is not a colour this page chose.
    args: engine === "chromium" ? ["--disable-lcd-text"] : [],
  });
  const say = (line) => console.log(`tonight: ${engine} ${line}`);
  const shot = async (page, name) => { if (shots) { await settle(page); await page.screenshot({ path: join(shots, `${engine}-${name}.png`) }); } };
  try {
    // ————— 1. every screen, every size, both lights —————
    for (const size of SIZES) {
      const name = size.join("x");
      const page = await open(browser, { size });
      let screens = 0;
      for (;;) {
        const where = `${engine} ${name} screen ${screens}`;
        await settle(page);
        await fits(page, where);
        await shot(page, `${name}-${screens}`);
        const lit = await page.locator(".exp-glow").evaluate((c) =>
          c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 200));
        assert.equal(lit, await page.locator(".exp-slot").count() > 0, `${where}: the drawing is ${lit ? "left over" : "missing"}`);
        assert.equal(await page.evaluate(() => document.activeElement?.id), "exp-title", `${where}: focus is not on the new heading`);
        await page.locator("#exp-red").click();
        await page.keyboard.press("Tab"); // a visible focus ring, which must be red too
        await settle(page);
        await fits(page, `${where} in red`);
        await onlyRed(page, where);
        await shot(page, `${name}-${screens}-red`);
        for (let i = 0; await page.locator("#exp-more").isVisible(); i++) {
          assert(i < 9, `${where}: "More below" never reaches the end`);
          await page.locator("#exp-more").click();
          await settle(page);
        }
        await fits(page, `${where} at its end`);
        await page.locator("#exp-red").click();
        screens++;
        if (await text(page, "#exp-next") === "Close") break;
        assert(screens < 9, "the walk does not end");
        await page.locator("#exp-next").click();
      }
      assert(screens >= 4 && screens % 2 === 0, `a walk of ${screens} screens is not a door, pairs and a close`);
      assert.match(await text(page, "#exp-title"), /^Now put the phone down and look up/);
      await page.locator("#exp-next").click();
      await page.locator("#experience").waitFor({ state: "hidden" });
      // Safari never focuses a clicked button, so there it has nothing to return to.
      if (engine === "chromium") assert.equal(await page.evaluate(() => document.activeElement?.id), "tonight-begin", "closing gives focus back to the button that opened it");
      say(`${name}: ${screens} screens fit, by night and in red`);
      await done(page);
    }

    // ————— 2 and 3. the finder —————
    for (const size of SIZES) {
      const page = await open(browser, { size, sensor: "granted" });
      await page.locator("#exp-next").click();
      const where = await text(page, ".exp-where");
      assert.equal(await sensors(page), 0, "sensors run before anyone asked");
      await page.locator("#exp-help").click();
      await page.waitForFunction(() => window.__sensors.size > 0);
      assert.match(await text(page, ".exp-turn"), /Starting/);
      await fits(page, "finder starting");
      let az = 10, alt = 80, words = "", moves = 0;
      const announced = new Set();
      for (; moves < 60; moves++) {
        await page.evaluate(([a, h]) => window.__hold(a, h), [az, alt]);
        words = await text(page, ".exp-turn");
        announced.add(await page.locator(".exp-status").textContent());
        if (moves === 0) {
          await fits(page, "finder guiding");
          await shot(page, `${size.join("x")}-finder`);
        }
        if (words === "Look here") break;
        const by = /little/i.test(words) ? 9 : 24;
        if (/right/.test(words)) az += by;
        else if (/left/.test(words)) az -= by;
        else if (/higher|raise/i.test(words)) alt += by;
        else if (/lower/i.test(words)) alt -= by;
        else assert.fail(`the finder said "${words}", which moves nobody`);
      }
      assert.equal(words, "Look here", "following the words does not arrive");
      await settle(page);
      assert(await page.locator(".exp-arrow .dot").isVisible(), "arrival needs a shape, not only a colour");
      assert(!(await page.locator(".exp-arrow .arrow").isVisible()), "the arrow still points after arrival");
      assert.match(await text(page, ".exp-finder .exp-note"), /off.*Search the sky all around/);
      assert.equal(await text(page, ".exp-finder .exp-where"), where, "the words must stay beside the arrow");
      await fits(page, "finder near");
      await shot(page, `${size.join("x")}-near`);
      await page.locator("#exp-red").click();
      await settle(page);
      await onlyRed(page, "finder near");
      await shot(page, `${size.join("x")}-near-red`);
      // The spoken line: polite, and far quieter than the sensor.
      assert.equal(await page.locator(".exp-status").getAttribute("role"), "status");
      const changes = await page.evaluate(async ([a, h]) => {
        let n = 0;
        const seen = new MutationObserver((l) => { n += l.length; });
        seen.observe(document.querySelector(".exp-status"), { childList: true, characterData: true, subtree: true });
        for (let i = 0; i < 6; i++) await window.__hold(a + (i % 2) * 50, h);
        seen.disconnect();
        return n;
      }, [az, alt]);
      assert(changes <= 2, `the status line chattered: ${changes} changes in about two and a half seconds`);

      assert.equal(await text(page, "#exp-next"), "I see it");
      await page.locator("#exp-next").click();
      assert.equal(await sensors(page), 0, "sensors still run after the stop is left");
      assert(await page.locator(".exp-verse").isVisible(), "seeing it leads to its story");
      await page.locator("#exp-back").click();
      await page.locator("#exp-help").click();
      await page.waitForFunction(() => window.__sensors.size > 0);
      await page.locator("#exp-back").click();
      assert.equal(await sensors(page), 0, "sensors still run after Back");
      assert.equal(await page.evaluate(() => document.activeElement?.id), "exp-help", "Back returns to the finder's button");
      await page.locator("#exp-help").click();
      await page.waitForFunction(() => window.__sensors.size > 0);
      await page.evaluate(() => window.__hidden(true));
      assert.equal(await sensors(page), 0, "sensors still run on a hidden page");
      await page.evaluate(() => window.__hidden(false));
      assert(await page.locator("#exp-help").isVisible(), "a hidden page returns to the same stop");
      await page.locator("#exp-help").click();
      await page.waitForFunction(() => window.__sensors.size > 0);
      await page.keyboard.press("Escape");
      await page.locator("#experience").waitFor({ state: "hidden" });
      await page.waitForFunction(() => window.__sensors.size === 0);
      say(`${size.join("x")}: the finder's words arrive after ${moves} moves; sensors stop every way out`);
      await done(page);
    }
    for (const [sensor, title] of [["denied", /not allowed/], ["none", /No compass/], ["plain", /quiet/]]) {
      const page = await open(browser, { size: [320, 568], sensor });
      await page.locator("#exp-next").click();
      const where = await text(page, ".exp-where");
      await page.locator("#exp-help").click();
      await page.waitForFunction((t) => new RegExp(t).test(document.querySelector(".exp-turn").textContent), title.source);
      assert(!(await page.locator(".exp-arrow").isVisible()), `${sensor}: an arrow with nothing behind it`);
      assert.equal(await text(page, ".exp-finder .exp-where"), where);
      assert.match(await page.locator(".exp-status").textContent(), title);
      await fits(page, `finder ${sensor}`);
      await shot(page, `finder-${sensor}`);
      await page.locator("#exp-next").click();
      assert(await page.locator(".exp-verse").isVisible(), `${sensor}: the walk goes on without the finder`);
      await done(page);
    }
    say("refusal, no compass and silence each say so and keep the words");

    // ————— 4. the voice —————
    {
      const page = await open(browser, { sensor: "granted" });
      assert.equal(await page.locator("#exp-aloud").getAttribute("aria-pressed"), "false");
      await page.locator("#exp-next").click();
      assert.equal((await voice(page)).said.length, 0, "it spoke before it was asked");
      await page.locator("#exp-aloud").click();
      const first = await voice(page);
      assert.equal(first.said[0], await text(page, "#exp-title"));
      for (const id of ["#exp-next", "#exp-next", "#exp-back"]) {
        const before = await voice(page);
        await page.locator(id).click();
        const after = await voice(page);
        assert(after.cancels > before.cancels, "a step did not cancel the voice");
        assert.equal(after.said[before.said.length], await text(page, "#exp-title"), "the new step is read from its title");
        assert.equal(after.queue, after.said.length - before.said.length, "old words are still queued");
      }
      await page.evaluate(() => window.__hidden(true));
      assert.equal((await voice(page)).queue, 0, "a hidden page is still talking");
      await page.evaluate(() => window.__hidden(false));
      assert.equal(await page.locator("#exp-aloud").getAttribute("aria-pressed"), "false", "the switch still says on");
      await page.locator("#exp-aloud").click();
      assert((await voice(page)).queue > 0);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => window.__voice.queue === 0);
      await page.locator("#tonight-begin").click();
      assert.equal(await page.locator("#exp-aloud").getAttribute("aria-pressed"), "false", "it is off again each time");
      say("read aloud is off until asked, and every way on cancels it");
      await done(page);
    }

    // ————— 5. day, and no night at all —————
    for (const size of SIZES) {
      const page = await open(browser, { at: NOON, size });
      assert.equal(await text(page, "#exp-next"), "Begin");
      assert.match(await text(page, ".exp-stage"), /go out when it is dark/);
      await fits(page, "waiting");
      await shot(page, `${size.join("x")}-waiting`);
      await page.locator("#exp-next").click();
      assert.equal(await page.locator("#exp-help").count(), 0, "the finder is offered in daylight");
      assert.match(await text(page, ".exp-find .exp-note"), /Once it is dark/);
      assert.match(await text(page, ".exp-when"), /Where to look at \d+:\d\d [ap]m/);
      await fits(page, "waiting, first stop");
      for (let i = 0; i < 8 && (await text(page, "#exp-next")) !== "Close"; i++) await page.locator("#exp-next").click();
      assert.match(await text(page, "#exp-title"), /^When it is dark/);
      await done(page);
      const none = await open(browser, { at: NO_NIGHT, station: NORTH, size });
      assert.equal(await text(none, "#exp-next"), "Close");
      assert.equal(await none.locator("#exp-back").count(), 0);
      await fits(none, "no night");
      await shot(none, `${size.join("x")}-none`);
      await none.locator("#exp-next").click();
      await none.locator("#experience").waitFor({ state: "hidden" });
      await done(none);
    }
    say("by day it waits for dark; with no dark it says so");

    // ————— 6. a guessed place —————
    for (const size of SIZES) {
      const page = await open(browser, { station: null, size });
      assert.match(await text(page, ".exp-place"), /guessing/);
      await fits(page, "guessed place");
      await shot(page, `${size.join("x")}-guessed`);
      await page.locator("#exp-location").click();
      await page.locator("#experience").waitFor({ state: "hidden" });
      await page.locator("#stationbar").waitFor({ state: "visible" });
      await done(page);
    }
    say("a guess says it is one and leads to the location editor");

    // ————— motion, for those who have not asked for less —————
    {
      const page = await open(browser, { motion: "no-preference" });
      assert.match(await page.locator(".exp-glow").evaluate((e) => getComputedStyle(e).animationName), /breathe/);
      await done(page);
      const still = await open(browser);
      assert.equal(await still.locator(".exp-glow").evaluate((e) => getComputedStyle(e).animationName), "none");
      await done(still);
    }
  } finally {
    await browser.close();
  }
}
console.log("tonight: all checks passed");
