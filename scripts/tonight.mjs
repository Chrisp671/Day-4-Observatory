// Drive "Begin tonight" (DEC-073) from its button to its last screen, in
// Chromium and in WebKit:
//   1. every screen of the walk at four sizes, by night and in red: nothing
//      clipped, nothing sideways, text and targets over the floors, and no
//      blue or white pixel anywhere in red mode, focus ring included;
//   2. "Help me find it" opens Find it (DEC-074) on that very thing and in the
//      same light; "I see it" goes on to the story, any other way out comes
//      back to the same screen, and the light chosen there comes back too;
//   3. the other three doors to Find it: always on Stargazer, and beside a
//      planet or a pattern only while it is well up in a dark sky, live. Each
//      gets its focus back. Find it itself is driven by its own script;
//   4. read aloud is off until asked for, and is cancelled by every step,
//      by hiding and by closing;
//   5. by day the walk can be looked through but the finder is not offered,
//      and where there is no dark at all it says so and offers only Close;
//   6. a guessed place says it is a guess and leads to the location editor,
//      and a device that gives no place at all is told so;
//   7. the walk keeps up with the sky and the place: a phone pocketed for
//      hours, a location that arrives late, and nothing touched when nothing
//      changed;
//   8. the Moon is drawn in its true shape, the drawing never lies behind the
//      bar's words, and no script can push the words sideways.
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
import { onClock } from "./instrument.mjs";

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
function standIns({ station, sensor, voices = "own" }) {
  localStorage.clear();
  if (station) localStorage.setItem("day4-observatory.station", JSON.stringify(station));
  const voice = window.__voice = { said: [], by: [], cancels: 0, queue: 0 };
  // "own": on the device. "away": only voices that send the words to a server.
  // "late": the device's own, but listed a moment after the first asking.
  const away = { lang: "en-US", localService: false, default: true, name: "away" }, own = { lang: "en-US", localService: true, default: false, name: "own" };
  let offered = voices === "own" ? [away, own] : voices === "away" ? [away] : [];
  const told = new Set();
  // "held": listed only when the check says so.
  window.__listVoices = () => { offered = [away, own]; for (const f of [...told]) f(); };
  Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: class { constructor(t) { this.text = t; } } });
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    getVoices() {
      if (voices === "late" && offered.length === 0) setTimeout(window.__listVoices, 200);
      return offered;
    },
    addEventListener(_, f) { told.add(f); },
    removeEventListener(_, f) { told.delete(f); },
    speak(u) { voice.said.push(u.text); voice.by.push(u.voice?.name ?? "the browser's choice"); voice.queue++; },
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

async function open(browser, { begin = true, size = [390, 844], at = DARK, station = HERE, sensor = "plain", motion = "reduce", zone = "America/New_York", place = null, voices = "own" } = {}) {
  const context = await browser.newContext({
    viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true,
    locale: "en-US", timezoneId: zone, reducedMotion: motion, serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.clock.setFixedTime(new Date(at));
  await page.addInitScript(standIns, { station, sensor, voices });
  if (place !== null) {
    // A browser that answers "where am I" only when the test says so.
    await page.addInitScript((p) => {
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
        getCurrentPosition(ok) { window.__answer = () => ok({ coords: { latitude: p.lat, longitude: p.lon, accuracy: 20 }, timestamp: Date.now() }); },
      } });
    }, place);
  }
  await page.goto(target.href, { waitUntil: "load" });
  if (place !== null) {
    await onClock(page);
    await page.locator("#guess-locate").click();
    await page.locator("#bar [data-go=home]").click();
  }
  if (!begin) await onClock(page);
  else {
    await page.locator("#home-go").click();
    await page.locator("#experience[open]").waitFor();
  }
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
const focused = (page) => page.evaluate(() => document.activeElement?.id);
const pressed = async (page, sel) => await page.locator(sel).getAttribute("aria-pressed") === "true";
/** Find it is up, over whatever opened it, on the thing named. */
async function lookingFor(page, title, where) {
  await page.locator("#findit[open]").waitFor();
  assert.equal(await text(page, "#fi-title"), title, `${where}: Find it is looking for something else`);
}
async function foundOut(page, where) {
  await page.locator("#findit").waitFor({ state: "hidden" });
  await settle(page);
  assert.equal(await sensors(page), 0, `${where}: sensors still run after Find it has closed`);
}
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
    const more = document.getElementById("exp-more"), caption = dialog.querySelector(".exp-caption");
    if (!more.hidden && caption !== null && innerWidth > innerHeight) {
      const a = more.getBoundingClientRect(), b = caption.getBoundingClientRect();
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push('"More below" lies over the caption');
    }
    // A script that scrolls something into view must not shift every word.
    dialog.scrollLeft = 200;
    if (dialog.scrollLeft !== 0) out.push(`the whole screen can be scrolled sideways, by ${dialog.scrollLeft}`);
    dialog.scrollLeft = 0;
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

/** With its own words taken away, nothing bright may be left behind the bar. */
async function barIsClear(page, where) {
  const clip = await page.locator(".exp-bar").boundingBox();
  await page.evaluate(() => { document.querySelector(".exp-bar").style.visibility = "hidden"; });
  const png = (await page.screenshot({ clip })).toString("base64");
  await page.evaluate(() => { document.querySelector(".exp-bar").style.visibility = ""; });
  const lit = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) > 110) n++;
    return n;
  }, png);
  // A few scenery stars are specks; a Moon is thousands of pixels.
  assert(lit < 60, `${where}: the drawing shows behind the bar's words (${lit} bright pixels)`);
}

/** Which part of the drawn Moon is lit, by sampling its disc: the bright share
 * of the face, and the direction of the light, clockwise from the right. */
const moonDrawn = (page) => page.locator(".exp-glow").evaluate((c) => {
  const slot = document.querySelector(".exp-slot").getBoundingClientRect(), art = c.parentElement.getBoundingClientRect();
  const k = c.width / c.clientWidth;
  const r = Math.min(slot.height * 0.5, slot.width * 0.36) * 0.6;
  const x0 = slot.left - art.left + slot.width / 2, y0 = slot.top - art.top + document.querySelector(".exp-stage").scrollTop + slot.height / 2;
  const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let all = 0, lit = 0, dark = 0, faint = 0, sx = 0, sy = 0;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (Math.hypot(x, y) > r * 0.97) continue;
    const v = d[(Math.round((y0 + y) * k) * c.width + Math.round((x0 + x) * k)) * 4];
    all++;
    if (v > 70) { lit++; sx += x; sy += y; } else { dark++; if (v > 8) faint++; }
  }
  return { share: lit / all, turn: Math.atan2(sy, sx), seen: dark === 0 ? 1 : faint / dark };
});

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
          await barIsClear(page, `${where} in red, scrolled ${i + 1}`);
        }
        await shot(page, `${name}-${screens}-red-end`);
        await fits(page, `${where} at its end`);
        await page.locator("#exp-red").click();
        // By night too, through every height a finger could stop at.
        for (const part of [0.15, 0.3, 0.45, 0.6, 0.8, 1]) {
          const can = await page.locator(".exp-stage").evaluate((e, p) => {
            e.scrollTop = (e.scrollHeight - e.clientHeight) * p;
            return e.scrollHeight - e.clientHeight > 1;
          }, part);
          if (!can) break;
          await settle(page);
          await barIsClear(page, `${where}, scrolled ${part}`);
          if (part === 0.45) await shot(page, `${name}-${screens}-scrolled`);
        }
        screens++;
        // After dark the walk's end first asks whether they saw it (DEC-083).
        const saw = page.locator("#exp-saw");
        if (await saw.count() > 0) {
          assert.match(await text(page, "#exp-title"), /^Now put the phone down and look up/);
          await saw.click();
          assert.equal(await text(page, "#exp-title"), "This night is kept.");
          await settle(page);
          await fits(page, `${where}, kept`);
          await shot(page, `${name}-kept`);
        }
        if (await text(page, "#exp-next") === "Close") break;
        assert(screens < 9, "the walk does not end");
        await page.locator("#exp-next").click();
      }
      assert(screens >= 4 && screens % 2 === 0, `a walk of ${screens} screens is not a door, pairs and a close`);
      await page.locator("#exp-next").click();
      await page.locator("#experience").waitFor({ state: "hidden" });
      // Safari never focuses a clicked button, so there it has nothing to return to.
      if (engine === "chromium") assert.equal(await page.evaluate(() => document.activeElement?.id), "home-go", "closing gives focus back to the button that opened it");
      say(`${name}: ${screens} screens fit, by night and in red`);
      await done(page);
    }

    // ————— 2. help me find it, and back —————
    for (const size of SIZES) {
      const at = `${engine} ${size.join("x")}`;
      const page = await open(browser, { size, sensor: "granted" });
      await page.locator("#exp-next").click();
      const [name, count] = [await text(page, "#exp-title"), await text(page, ".exp-count")];
      assert.equal(await sensors(page), 0, "sensors run before anyone asked");
      await page.locator("#exp-red").click();
      await page.locator("#exp-help").click();
      await lookingFor(page, name, at);
      await page.waitForFunction(() => window.__sensors.size > 0);
      assert(await pressed(page, "#fi-red"), `${at}: Find it opened out of the red light`);
      await onlyRed(page, `${at}: Find it from the walk`);
      await shot(page, `${size.join("x")}-help-red`);
      // Not found: the same screen, in the light chosen there.
      await page.locator("#fi-red").click();
      await page.locator("#fi-close").click();
      await foundOut(page, at);
      assert(!await pressed(page, "#exp-red"), `${at}: the light chosen in Find it was lost`);
      assert.deepEqual([await text(page, "#exp-title"), await text(page, ".exp-count")], [name, count], `${at}: closing Find it lost the place`);
      assert.equal(await focused(page), "exp-help", `${at}: closing Find it gives focus back to its button`);
      await fits(page, `${at}: back from Find it`);
      // Escape closes the top screen only.
      await page.locator("#exp-help").click();
      await lookingFor(page, name, at);
      await page.locator("#fi-red").click();
      await page.keyboard.press("Escape");
      await foundOut(page, `${at} Escape`);
      assert(await page.locator("#exp-help").isVisible(), `${at}: Escape closed the walk as well`);
      assert.equal(await focused(page), "exp-help");
      assert(await pressed(page, "#exp-red"), `${at}: red light did not come back`);
      // Found: on to its story.
      await page.locator("#exp-help").click();
      await lookingFor(page, name, at);
      await page.locator("#fi-main").click();
      assert.equal(await text(page, "#fi-main"), "Go on", `${at}: the moment of finding it leads on`);
      await page.locator("#fi-main").click();
      await foundOut(page, `${at} found`);
      assert(await page.locator(".exp-verse").isVisible(), `${at}: seeing it leads to its story`);
      assert.deepEqual([await text(page, "#exp-title"), await text(page, ".exp-count")], [name, count]);
      assert.equal(await focused(page), "exp-title");
      assert(await pressed(page, "#exp-red"));
      await onlyRed(page, `${at}: the story after Find it`);
      await done(page);
    }
    for (const sensor of ["denied", "none", "plain"]) {
      const page = await open(browser, { size: [320, 568], sensor });
      await page.locator("#exp-next").click();
      const where = await text(page, ".exp-where");
      await page.locator("#exp-help").click();
      await page.locator("#fi-close").click();
      await foundOut(page, sensor);
      assert.equal(await text(page, ".exp-where"), where, `${sensor}: the words must be there without the compass`);
      await page.locator("#exp-next").click();
      assert(await page.locator(".exp-verse").isVisible(), `${sensor}: the walk goes on without the compass`);
      await done(page);
    }
    say("Help me find it: found goes on to the story, anything else comes back; the light goes both ways");

    // ————— 3. the other doors —————
    for (const size of SIZES) {
      const at = `${engine} ${size.join("x")}`;
      const EVENING = "2026-12-04T01:00:00.000Z";
      const page = await open(browser, { begin: false, size, at: EVENING, sensor: "granted", station: { lat: 41.88, lon: -87.63, tz: "America/Chicago" } });
      const top = await page.evaluate(() => ["#findit-open", "#sky"].map((s) => document.querySelector(s).getBoundingClientRect()).map((r) => [r.top, r.bottom, r.height, r.left, r.right]));
      const [find, dial] = top;
      assert(find[2] >= 48, `${at}: a door under 48px`);
      assert(find[1] <= dial[0] + 1 && find[4] <= size[0], `${at}: the door collides`);
      if (size[0] === 390) assert(dial[0] <= 330, `${at}: the dial starts at ${dial[0]}px`);
      await page.locator("#findit-open").click();
      await page.locator("#findit[open]").waitFor();
      assert.equal(await sensors(page), 0, `${at}: a list needs no sensors`);
      assert.match(await text(page, "#findit"), /Saturn/);
      await page.locator("#fi-close").click();
      await foundOut(page, at);
      assert.equal(await focused(page), "findit-open", `${at}: focus did not come back to Find something`);

      await page.locator("#tab-planets").click();
      const saturn = page.locator('[data-find="Saturn"]');
      if (!await saturn.isVisible()) await page.locator('.pbtn[data-planet="Saturn"]').click();
      assert.match(await text(page, "#planet-detail-saturn .pvis"), /Up now and the sky is dark/);
      const box = await saturn.boundingBox();
      assert(box.height >= 48 && box.width >= 48, `${at}: Find it is ${box.width}x${box.height}`);
      await saturn.click();
      await lookingFor(page, "Saturn", at);
      await page.locator("#fi-close").click();
      await foundOut(page, at);
      assert.equal(await page.evaluate(() => document.activeElement?.dataset?.find), "Saturn", `${at}: focus did not come back to Saturn's door`);
      // Venus is down: the sentence is there, and the door is not.
      await page.locator('.pbtn[data-planet="Venus"]').click();
      assert.match(await text(page, "#planet-detail-venus .pvis"), /Below the horizon/);
      assert(!await page.locator('[data-find="Venus"]').isVisible(), `${at}: a door to a planet that is down`);
      await page.locator('.pbtn[data-planet="Saturn"]').click();

      await page.locator("#tab-constellations").click();
      const door = page.locator("#chart-find");
      const name = await door.getAttribute("data-find");
      assert.match(await text(page, "#chart-vis"), /Up now and the sky is dark/);
      await door.click();
      await page.locator("#findit[open]").waitFor();
      await page.waitForFunction(() => window.__sensors.size > 0);
      await page.locator("#fi-close").click();
      await foundOut(page, at);
      assert.equal(await focused(page), "chart-find", `${at}: focus did not come back to ${name}'s door`);

      // A held clock and a moved one show another sky.
      const shut = async (why) => {
        await page.locator("#tab-planets").click();
        assert(!await saturn.isVisible(), `${at}: Find it is offered ${why}`);
        await page.locator("#tab-constellations").click();
        assert(!await door.isVisible(), `${at}: Find it is offered for a pattern ${why}`);
        await page.locator("#tab-day4").click();
      };
      await page.locator("#tab-day4").click();
      await page.locator("#freeze").click();
      await shut("on a held clock");
      await page.locator("#now").click();
      await page.locator("#tab-planets").click();
      assert(await saturn.isVisible(), `${at}: the door did not come back with the present`);
      await page.locator("#tab-day4").click();
      await page.locator("#steppers button").last().click();
      await shut("for another hour");
      await done(page);
    }
    {
      const page = await open(browser, { begin: false, at: NOON });
      for (const tab of ["#tab-planets", "#tab-constellations"]) {
        await page.locator(tab).click();
        assert.equal(await page.locator(".finddoor:visible").count(), 0, "a door to a thing in daylight");
      }
      await done(page);
      // "Set my location" inside Find it must open the place question on top.
      const lost = await open(browser, { station: null, sensor: "granted" });
      await lost.locator("#exp-next").click();
      await lost.locator("#exp-help").click();
      await lost.evaluate(() => window.__hold(0, 40));
      await lost.locator("#fi-yes", { hasText: /Set my location|Yes, line it up/ }).waitFor();
      if (/line/.test(await text(lost, "#fi-yes"))) await lost.locator("#fi-no").click();
      await lost.locator("#fi-yes", { hasText: "Set my location" }).click();
      // The question opens over the walk, and goes back to it (DEC-080).
      await lost.locator("#place[open]").waitFor();
      assert.equal(await lost.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("dialog")?.id), "place", "the place question is not on top");
      await done(lost);
      const unknown = await open(browser, { begin: false, station: null, zone: "UTC" });
      for (const tab of ["#tab-planets", "#tab-constellations"]) {
        await unknown.locator(tab).click();
        assert.equal(await unknown.locator(".finddoor:visible").count(), 0, "a door in a sky over nobody");
      }
      await done(unknown);
    }
    say("three more doors: open only to what is up, dark and live, and each gets its focus back");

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
      // Quiet while Find it is up, and the words again on the way back.
      while (await page.locator("#exp-help").count() === 0) await page.locator("#exp-back").click();
      const until = (await voice(page)).said.length;
      await page.locator("#exp-help").click();
      // Eyes are on the sky now, so the way there is what gets read out.
      await page.waitForFunction((n) => window.__voice.said.length > n, until);
      await page.waitForTimeout(400);
      const guided = await voice(page), line = await text(page, ".fi-status");
      assert.equal(guided.said.slice(-guided.queue).join(" "), line, "the voice and the finder do not say the same");
      await page.locator("#fi-close").click();
      await page.waitForFunction(() => window.__voice.queue > 0);
      await page.evaluate(() => window.__hidden(true));
      assert.equal((await voice(page)).queue, 0, "a hidden page is still talking");
      await page.evaluate(() => window.__hidden(false));
      assert.equal(await page.locator("#exp-aloud").getAttribute("aria-pressed"), "false", "the switch still says on");
      await page.locator("#exp-aloud").click();
      assert((await voice(page)).queue > 0);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => window.__voice.queue === 0);
      await page.locator("#home-go").click();
      assert.equal(await page.locator("#exp-aloud").getAttribute("aria-pressed"), "false", "it is off again each time");
      assert.deepEqual([...new Set((await voice(page)).by)], ["own"], "words went to a voice that is not on the device");
      say("read aloud is off until asked, and every way on cancels it");
      await done(page);

      const late = await open(browser, { sensor: "granted", voices: "late" });
      await late.locator("#exp-aloud").click();
      await late.waitForFunction(() => window.__voice.said.length > 0, null, { timeout: 4000 });
      assert.equal(await late.locator("#exp-aloud").getAttribute("aria-pressed"), "true");
      await done(late);

      // A second tap, or closing, while the voices are still being found.
      for (const stop of ["#exp-aloud", "#exp-close"]) {
        const twice = await open(browser, { sensor: "granted", voices: "held" });
        await twice.locator("#exp-aloud").click();
        assert.equal(await twice.locator("#exp-aloud").getAttribute("aria-pressed"), "true", "asked for, and it does not say so");
        await twice.locator(stop).click();
        await twice.evaluate(() => window.__listVoices());
        await twice.waitForTimeout(1700); // past the wait it would have given up at
        assert.equal((await voice(twice)).said.length, 0, `speech began after ${stop} had stopped it`);
        assert.equal(await twice.locator("#exp-aloud").getAttribute("aria-pressed"), "false");
        await done(twice);
      }

      // Told there is none, and then the device lists one after all.
      const slow = await open(browser, { sensor: "granted", voices: "held" });
      const named = () => slow.locator("#exp-aloud").evaluate((b) => [b.textContent, b.getAttribute("aria-label"), b.title, b.getAttribute("aria-pressed")]);
      await slow.locator("#exp-aloud").click();
      await slow.waitForFunction(() => document.querySelector("#exp-aloud").textContent === "No voice here", null, { timeout: 5000 });
      await slow.evaluate(() => window.__listVoices());
      await slow.locator("#exp-aloud").click();
      assert.deepEqual(await named(), ["Read aloud", null, "", "true"], "it speaks while saying it cannot");
      assert((await voice(slow)).said.length > 0);
      await slow.locator("#exp-aloud").click();
      assert.deepEqual(await named(), ["Read aloud", null, "", "false"]);
      assert.equal((await voice(slow)).queue, 0);
      await done(slow);

      for (const size of [[320, 568], [844, 390]]) {
        const none = await open(browser, { size, sensor: "granted", voices: "away" });
        await none.locator("#exp-aloud").click();
        await none.waitForFunction(() => document.querySelector("#exp-aloud").textContent === "No voice here");
        assert.equal(await none.locator("#exp-aloud").getAttribute("aria-pressed"), "false", "it says on, and nothing speaks");
        assert.match(await none.locator("#exp-aloud").getAttribute("aria-label"), /not sent away/);
        await none.locator("#exp-next").click();
        assert.equal((await voice(none)).said.length, 0, "words were sent away to be spoken");
        assert(await none.evaluate(() => { const b = document.querySelector("#exp-aloud").parentElement; return b.scrollWidth <= b.clientWidth && b.lastElementChild.getBoundingClientRect().right <= innerWidth; }), "the bar no longer fits");
        await done(none);
      }
      say("only a voice on the device is used; with none it says so and stays silent");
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
      await page.locator("#place[open]").waitFor();
      await done(page);
    }
    say("a guess says it is one and leads to the location editor");

    for (const size of SIZES) {
      const page = await open(browser, { station: null, size, zone: "UTC" });
      assert.match(await text(page, ".exp-place"), /We do not know where you are yet\. This is only an example sky\./);
      assert.doesNotMatch(await text(page, ".exp-stage"), /guessing|near \./);
      const set = await page.locator("#exp-location").boundingBox();
      const nav = await page.locator(".exp-nav").boundingBox();
      assert(set.y + set.height <= nav.y, "Set my location must be on the first screen without scrolling");
      const more = await page.locator("#exp-more").boundingBox();
      assert(more === null || set.y + set.height <= more.y, "Set my location runs under \"More below\"");
      await fits(page, "no place at all");
      await shot(page, `${size.join("x")}-unknown`);
      await page.locator("#exp-location").click();
      await page.locator("#place[open]").waitFor();
      await done(page);
    }
    say("a device that gives no place is told so, and led to set one");

    // ————— 7. keeping up —————
    {
      const active = (page) => page.evaluate(() => document.activeElement?.id);
      const pocket = async (page, until) => {
        await page.evaluate(() => window.__hidden(true));
        await page.clock.setFixedTime(new Date(until));
        await page.evaluate(() => window.__hidden(false));
        await settle(page);
      };
      /** Counts what an assistive technology or a voice would notice. */
      const still = (page) => page.evaluate(() => {
        window.__stirs = 0;
        new MutationObserver((l) => { window.__stirs += l.length; })
          .observe(document.getElementById("experience"), { subtree: true, childList: true, characterData: true });
        document.addEventListener("focusin", () => { window.__stirs++; });
      });
      const evening = "2026-12-04T01:00:00.000Z"; // 7 pm in Chicago
      const CHICAGO = { lat: 41.88, lon: -87.63, tz: "America/Chicago" };
      const find = async (page, title) => {
        for (let i = 0; i < 6; i++) {
          await page.locator("#exp-next").click();
          if (await page.locator("#exp-help").count() > 0 && await text(page, "#exp-title") === title) return;
        }
        assert.fail(`no ${title} in this walk`);
      };

      // Ten minutes and three hours in a pocket, on the same thing.
      const page = await open(browser, { at: evening, station: CHICAGO });
      await find(page, "Saturn");
      const south = await text(page, ".exp-where");
      await still(page);
      await pocket(page, "2026-12-04T01:04:00.000Z");
      await page.waitForTimeout(1200);
      assert.equal(await page.evaluate(() => window.__stirs), 0, "a glance away for four minutes stirs the page");
      await pocket(page, "2026-12-04T04:00:00.000Z");
      assert.equal(await text(page, "#exp-title"), "Saturn");
      assert.notEqual(await text(page, ".exp-where"), south, "three hours on, the direction is the old one");
      assert.equal(await active(page), "exp-title", "fresh words must not take the focus");
      await fits(page, "refreshed");
      await shot(page, "refreshed");
      // At 3 am Saturn has set.
      await pocket(page, "2026-12-04T09:00:00.000Z");
      assert.doesNotMatch(await text(page, ".exp-stage"), /1:3\d am/, "an 'until' that has passed is still on the screen");
      assert.match(await text(page, ".exp-why"), /Saturn can no longer be seen well/);
      assert.equal(await text(page, "#exp-next"), "Begin");
      assert.equal(await active(page), "exp-title");
      await fits(page, "gently back at the door");
      await shot(page, "back-at-the-door");
      await page.locator("#exp-next").click();
      await page.locator("#exp-back").click();
      assert.equal(await page.locator(".exp-why").count(), 0, "the reason is given once");
      await done(page);

      // With nobody touching it, and no pocket: the screen stands open past the hour.
      const open2 = await open(browser, { at: evening, station: CHICAGO });
      await find(open2, "Saturn");
      const before = await text(open2, ".exp-where");
      await open2.clock.setFixedTime(new Date("2026-12-04T04:00:00.000Z"));
      await open2.waitForFunction((w) => document.querySelector(".exp-where").textContent !== w, before);
      await done(open2);

      // The walk waits under Find it, and catches up on the way out.
      const under = await open(browser, { at: evening, station: CHICAGO, sensor: "granted" });
      await find(under, "Saturn");
      await under.locator("#exp-help").click();
      await lookingFor(under, "Saturn", "an hour in Find it");
      await still(under);
      await under.clock.setFixedTime(new Date("2026-12-04T09:00:00.000Z"));
      await under.waitForTimeout(1300);
      assert.equal(await under.evaluate(() => window.__stirs), 0, "the walk stirs under Find it");
      await under.locator("#fi-close").click();
      await under.locator(".exp-why").waitFor();
      assert.match(await text(under, ".exp-why"), /Saturn can no longer be seen well/);
      assert.equal(await active(under), "exp-title");
      await done(under);

      // A step taken late is a step into the sky of that minute.
      const late = await open(browser, { at: evening, station: CHICAGO });
      await late.evaluate(() => { window.setInterval = () => 0; });
      await late.clock.setFixedTime(new Date("2026-12-04T09:00:00.000Z"));
      for (let i = 0; i < 6 && await late.locator("#exp-saw").count() === 0; i++) {
        await late.locator("#exp-next").click();
        assert.doesNotMatch(await text(late, ".exp-stage"), /Saturn/, "a late step shows a planet that has set");
      }
      await done(late);

      // The answer to "Use my location" comes while the walk is open.
      for (const finding of [false, true]) {
        const moved = await open(browser, { at: evening, station: null, zone: "America/Chicago", place: { lat: 25.9, lon: -97.5 }, sensor: "granted" });
        assert.match(await text(moved, ".exp-place"), /guessing/);
        const guess = await text(moved, "#exp-title");
        if (finding) {
          await find(moved, "Saturn");
          await moved.locator("#exp-help").click();
          await moved.waitForFunction(() => window.__sensors.size > 0);
        }
        await moved.evaluate(() => window.__answer());
        if (finding) {
          await moved.waitForTimeout(1500);
          assert.equal(await sensors(moved) > 0, true, "Find it stopped though its target is still up");
          await lookingFor(moved, "Saturn", "a late location");
          await moved.locator("#fi-close").click();
          await foundOut(moved, "a late location");
          assert.equal(await text(moved, "#exp-title"), "Saturn");
          for (let i = 0; i < 6 && await moved.locator("#exp-back").count() > 0; i++) await moved.locator("#exp-back").click();
        } else {
          await moved.waitForFunction(() => !/guessing/.test(document.querySelector(".exp-place").textContent));
          assert.equal(await active(moved), "exp-title");
        }
        assert.doesNotMatch(await text(moved, ".exp-place"), /guessing/);
        assert.equal(await moved.locator("#exp-location").count(), 0);
        const now = await text(moved, "#exp-title");
        assert.notEqual(now, guess, "the walk still reads the guess's sky");
        await moved.locator("#exp-close").click();
        // Under the front door the instrument is left alone (DEC-085); opened, it agrees.
        await onClock(moved);
        await moved.waitForFunction((w) => document.getElementById("tonight-line").textContent.includes(w), now, { timeout: 3000 })
          .catch(() => assert.fail("the walk and the page disagree"));
        await done(moved);
      }
      say("the walk keeps up with the hour and the place, and stirs nothing when nothing changed");
    }

    // ————— 8. the Moon's own shape —————
    for (const [name, at, low, high] of [
      ["crescent", "2027-01-10T23:45:00.000Z", 0.04, 0.2],
      ["quarter", "2027-01-15T23:45:00.000Z", 0.4, 0.62],
      ["gibbous", "2027-01-19T01:00:00.000Z", 0.7, 0.92],
      ["full", "2027-01-22T03:00:00.000Z", 0.97, 1],
    ]) {
      const page = await open(browser, { at, station: { lat: 41.88, lon: -87.63, tz: "America/Chicago" } });
      await shot(page, `moon-${name}-door`);
      for (let i = 0; i < 6; i++) {
        await page.locator("#exp-next").click();
        if (await text(page, "#exp-title") === "The Moon") break;
      }
      await settle(page);
      assert.match(await text(page, ".exp-caption"), /A drawing, with the Moon’s true shape/);
      const seen = await moonDrawn(page);
      assert(seen.share >= low && seen.share <= high, `${name}: ${(seen.share * 100).toFixed(0)}% of the drawn face is lit`);
      // After sunset the light comes from below and from the west, on the right.
      if (name !== "full") assert(Math.abs(seen.turn) < 1.6, `${name}: lit from ${seen.turn.toFixed(2)}`);
      assert(seen.seen > 0.9, `${name}: the dark part cannot be seen at all`);
      await shot(page, `moon-${name}`);
      await page.locator("#exp-red").click();
      await onlyRed(page, `${name} in red`);
      await shot(page, `moon-${name}-red`);
      await page.locator("#exp-next").click();
      await shot(page, `moon-${name}-story-red`);
      await done(page);
    }
    // The Moon is the brightest thing drawn: scrolled, it must not cross the bar.
    for (const size of [[320, 568], [844, 390]]) {
      const page = await open(browser, { size, at: "2027-01-22T03:00:00.000Z", station: { lat: 41.88, lon: -87.63, tz: "America/Chicago" } });
      await page.locator("#exp-next").click();
      assert.equal(await text(page, "#exp-title"), "The Moon");
      for (const light of ["pale", "red"]) {
        let far = 0;
        for (let y = 0; y <= 240; y += 16) {
          const at = await page.locator(".exp-stage").evaluate((e, to) => { e.scrollTop = to; return e.scrollTop; }, y);
          if (at < far) break;
          far = at;
          await settle(page);
          await barIsClear(page, `${size.join("x")} Moon in ${light}, scrolled ${at}`);
          if (y === 64) await shot(page, `${size.join("x")}-moon-${light}-scrolled`);
        }
        assert(far > 40, `${size.join("x")}: nothing scrolled, so nothing was proved`);
        await page.locator(".exp-stage").evaluate((e) => { e.scrollTop = 0; });
        await settle(page);
        await fits(page, `${size.join("x")} Moon in ${light}`);
        await shot(page, `${size.join("x")}-moon-${light}`);
        await page.locator("#exp-red").click();
      }
      await done(page);
    }
    say("the Moon is drawn as it is: crescent, quarter, gibbous and full");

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
