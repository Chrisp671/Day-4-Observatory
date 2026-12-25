// The Messier list, used as its owner would.
//   ENGINE=chromium|webkit node scripts/messier.mjs <url> [folder for pictures]
// By night, by day, with no dark at all and from a place that is only a guess:
// what is offered is up, the drawings are red in red light, one that is found
// turns its light gold and stays found, and Find it opens and comes back.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const playwright = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = process.argv[2] ?? "http://127.0.0.1:4173/", out = process.argv[3] ?? "";
const NIGHT = "2026-12-11T03:30:00Z", MOON = "2026-12-22T03:30:00Z", DAY = "2026-12-10T19:00:00Z", JUNE = "2026-06-20T20:00:00Z";
const HOME = { lat: 32.65, lon: -97.38, tz: "America/Chicago", city: "Fort Worth, Texas, US" };
const NORTH = { lat: 69.65, lon: 18.96, tz: "Europe/Oslo", city: "Tromso, NO" };
const SIZES = [[320, 568], [390, 844], [844, 390], [820, 1180]];

async function visit(browser, { size = [390, 844], iso = NIGHT, station = HOME, found = "" } = {}) {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true, timezoneId: "America/Chicago" });
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  await p.addInitScript(([s, f, from]) => {
    if (s) localStorage.setItem("day4-observatory.station", JSON.stringify(s));
    if (f && localStorage.getItem("day4.messier") === null) localStorage.setItem("day4.messier", f);
    // The real clock, set to another day: a faked one slows WebKit to a crawl.
    const by = from - Date.now(), Real = Date;
    globalThis.Date = class extends Real {
      constructor(...a) { if (a.length === 0) super(Real.now() + by); else super(...a); }
      static now() { return Real.now() + by; }
    };
  }, [station, found, Date.parse(iso)]);
  await p.goto(url, { waitUntil: "networkidle" });
  return p;
}
const open = async (p) => {
  await p.locator("#bar [data-go=stars]").tap();
  await p.locator("#pg-messier").tap();
  assert(await p.locator("#messier").evaluate((d) => d.open));
};
const done = async (p) => { assert.deepEqual(p.errors, []); await p.context().close(); };
const focused = (p) => p.evaluate(() => document.activeElement?.id);

/** True of every page of it. In red light the pixels are read, drawings and all. */
async function sound(p, name) {
  const bad = await p.evaluate(() => {
    const d = document.getElementById("messier"), body = d.querySelector(".fi-body"), bad = [];
    if (body.scrollWidth > body.clientWidth + 1) bad.push("the page runs off its side");
    for (const e of d.querySelectorAll("*")) {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || e.closest("svg")) continue;
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== "");
      if ((own || e.tagName === "INPUT") && parseFloat(getComputedStyle(e).fontSize) < 18) bad.push(`small type "${e.textContent}"`);
      if (own && (r.left < -1 || r.right > innerWidth + 1)) bad.push(`cut: "${e.textContent}"`);
      if (["BUTTON", "INPUT"].includes(e.tagName) && (r.height < 48 || r.width < 48)) bad.push(`small target "${e.textContent}" ${r.height}`);
    }
    return bad;
  });
  assert.deepEqual(bad, [], name);
  const png = await p.screenshot(out ? { path: `${out}/${name}.png` } : {});
  if (!(await p.locator("#messier").evaluate((d) => d.classList.contains("red")))) return;
  const worst = await p.evaluate(async (b64) => {
    const im = new Image();
    im.src = `data:image/png;base64,${b64}`;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = im.width; c.height = im.height;
    const x = c.getContext("2d");
    x.drawImage(im, 0, 0);
    const { data } = x.getImageData(0, 0, c.width, c.height);
    let worst = 0, lit = 0;
    for (let i = 0; i < data.length; i += 4) {
      worst = Math.max(worst, data[i + 1] - data[i] * 0.45, data[i + 2] - data[i] * 0.45);
      if (data[i] > 100) lit++;
    }
    return { worst, lit };
  }, png.toString("base64"));
  assert(worst.lit > 500, `${name}: nothing is drawn`);
  assert(worst.worst < 12, `${name}: a pixel is not red (${worst.worst.toFixed(0)})`);
}

for (const engine of process.env.ENGINE ? [process.env.ENGINE] : ["chromium", "webkit"]) {
  const browser = await playwright[engine].launch({ args: engine === "chromium" ? ["--disable-lcd-text"] : [] });
  const say = (line) => console.log(`messier: ${engine} ${line}`);

  for (const size of SIZES) {
    const p = await visit(browser, { size, found: "42:2026-12-01,45:2026-12-01" }), tag = `${engine}-${size.join("x")}`;
    await open(p);
    assert.equal(await p.locator("#ms-red").getAttribute("aria-pressed"), "true", "it must open in red light when it is dark");
    await sound(p, `${tag}-list-red`);
    await p.locator("#ms-1, #ms-faint").first().scrollIntoViewIfNeeded();
    await sound(p, `${tag}-list-red-low`);
    await p.locator("#ms-31").tap();
    await sound(p, `${tag}-one-red`);
    await p.locator("#ms-red").tap();
    await sound(p, `${tag}-one`);
    await p.locator("#messier .fi-body").evaluate((b) => { b.scrollTop = 1e6; });
    await sound(p, `${tag}-one-low`);
    await p.locator("#ms-back").tap();
    await p.locator("#ms-all").tap();
    assert.equal(await p.locator("#messier .ms-row").count(), 110);
    await sound(p, `${tag}-all`);
    await done(p);
  }
  say("four sizes: nothing cut, small or, in red light, anything but red");

  {
    const p = await visit(browser);
    await open(p);
    assert.equal(await focused(p), "ms-title");
    for (const n of [31, 42, 45]) assert.equal(await p.locator(`#ms-${n}`).count(), 1, `M${n} is up`);
    for (const n of [13, 8, 57]) assert.equal(await p.locator(`#ms-${n}`).count(), 0, `M${n} is not up`);
    await p.locator("#ms-37").scrollIntoViewIfNeeded();
    const y = await p.locator("#messier .fi-body").evaluate((b) => b.scrollTop);
    await p.locator("#ms-37").tap();
    assert.equal(await p.locator("#ms-title").innerText(), "M37");
    await p.locator("#ms-show").tap();
    assert.equal(await p.locator("#fi-title").innerText(), "M37", "Find it opened on something else");
    assert(await p.locator("#findit").evaluate((d) => d.classList.contains("red")), "the red light was lost on the way");
    await p.locator("#findit").evaluate((d) => d.close());
    await p.waitForFunction(() => document.activeElement?.id === "ms-show");
    // Looking comes before finding: the foot offers what is next, and says so once.
    const foot = () => p.locator("#messier .fi-foot .fi-go").innerText();
    assert.equal(await foot(), "Show me where");
    await p.locator("#ms-show").tap();
    await p.locator("#findit .fi-go").tap(); // I see it
    await p.waitForFunction(() => !document.getElementById("findit").open && document.activeElement?.id === "ms-found");
    assert.equal(await foot(), "I found it");
    assert.equal(await p.locator("#ms-show").count(), 1, "the way to it is gone");
    await p.locator("#ms-found").tap();
    assert.equal(await p.locator("#messier .ms-big").innerText(), "Your first of the 110.");
    assert.equal(await p.locator("#messier .ms-board .new").count(), 1, "its light did not come on");
    assert.match(await p.locator("#messier .ms-gotline").innerText(), /You found it on December 10, 2026/);
    assert.equal(await p.locator("#messier .sc-count").innerText(), "1 of 110 found");
    await p.locator("#ms-found").tap(); // Done
    assert.equal(await focused(p), "ms-37", "coming back lost its place");
    const back = await p.locator("#messier .fi-body").evaluate((b) => b.scrollTop);
    assert(Math.abs(back - y) < 60, `coming back moved the list from ${y} to ${back}`);
    assert.equal(await p.locator("#messier .ms-board .on").count(), 1);
    // Kept by the device, and there after a reload.
    await p.reload({ waitUntil: "networkidle" });
    await open(p);
    assert.equal(await p.locator("#messier .ms-board .on").count(), 1, "what was found was forgotten");
    // Already found it: the button under the words says so at once, and a keyboard keeps its place.
    await p.locator("#ms-42").tap();
    await p.locator("#messier .fi-body #ms-found").press("Enter");
    assert.equal(await p.locator("#messier .ms-big").innerText(), "Your 2nd of the 110.");
    assert.equal(await p.evaluate(() => document.activeElement?.closest(".fi-foot") ? document.activeElement.textContent : "lost"), "Done");
    await p.locator("#ms-undo").tap();
    await p.locator("#ms-back").tap();
    await p.locator("#ms-37").tap();
    await p.locator("#ms-undo").tap();
    assert.equal(await p.locator("#messier .sc-count").innerText(), "110 to find");
    // A cold thumb loses nothing.
    await p.locator("#ms-undo").tap();
    assert.match(await p.locator("#messier .ms-gotline").innerText(), /December 10, 2026/);
    await p.locator("#ms-back").tap();
    await p.locator("#ms-found-list").tap();
    assert.equal(await p.locator("#messier .ms-row").count(), 1);
    assert.match(await p.locator("#messier .ms-row").innerText(), /December 10, 2026/);
    await p.locator("#ms-37").tap();
    // Escape goes back one step before it goes out.
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("#ms-title").innerText(), "The Messier list");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("#messier").evaluate((d) => d.open), false);
    await done(p);
  }
  {
    // A device that will not save: nothing is lost while the page is open, and it says so.
    const p = await visit(browser), note = p.locator("#messier .sc-note", { hasText: "could not save" });
    const refuse = (on) => p.evaluate((no) => {
      const real = globalThis.realSet ??= Storage.prototype.setItem;
      Storage.prototype.setItem = no ? () => { throw new DOMException("full", "QuotaExceededError"); } : real;
    }, on);
    await refuse(true);
    await open(p);
    await p.locator("#ms-37").tap();
    await p.locator("#ms-found").tap();
    assert.equal(await note.count(), 1);
    await p.locator("#ms-close").tap();
    await p.locator("#pg-messier").tap();
    assert.equal(await p.locator("#messier .ms-board .on").count(), 1, "an unsaved find was lost before the page was closed");
    assert.equal(await note.count(), 1, "it no longer says that it is not saved");
    // Once there is room it is saved, and the warning goes.
    await refuse(false);
    await p.locator("#ms-close").tap();
    await p.locator("#pg-messier").tap();
    assert.equal(await note.count(), 0);
    await p.reload({ waitUntil: "networkidle" });
    await open(p);
    assert.equal(await p.locator("#messier .ms-board .on").count(), 1, "it was never saved");
    await done(p);
  }
  say("found, kept, taken off again; Find it opens on it and comes back; Escape goes one step at a time");

  {
    const p = await visit(browser);
    await open(p);
    await p.locator("#ms-all").tap();
    const names = () => p.locator("#messier .ms-row .fi-name").allInnerTexts();
    await p.locator("#ms-search").fill("ngc 224");
    assert.deepEqual(await names(), ["The Andromeda Galaxy"]);
    await p.locator("#ms-search").fill("orion");
    assert.equal((await names()).length, 3);
    await p.locator("#ms-search").fill("zzz");
    assert.match(await p.locator("#messier .fi-body").innerText(), /Nothing by that name/);
    await p.locator("#ms-search").fill("8");
    await p.locator("#ms-8").tap();
    assert.match(await p.locator("#messier .sc-card").innerText(), /best on evenings in August/);
    assert.equal(await p.locator("#ms-show").count(), 0, "nobody is sent to look for what is down");
    await done(p);
  }
  say("search by number, name and constellation; what is not up says when it will be");

  {
    const p = await visit(browser, { found: "42:2026-12-01" });
    await open(p);
    const tabs = () => p.locator("#messier [role=tablist] [role=tab]").evaluateAll((all) => all.map((t) => [t.id, t.ariaSelected, t.tabIndex, t.getAttribute("aria-controls")].join(" ")));
    const UP = ["ms-up true 0 ms-panel", "ms-all false -1 ms-panel"], ALL = ["ms-up false -1 ms-panel", "ms-all true 0 ms-panel"];
    assert.deepEqual(await tabs(), UP);
    await p.locator("#ms-up").focus();
    for (const [key, id, now] of [["ArrowRight", "ms-all", ALL], ["ArrowRight", "ms-up", UP], ["End", "ms-all", ALL], ["Home", "ms-up", UP], ["ArrowLeft", "ms-all", ALL], ["ArrowLeft", "ms-up", UP]]) {
      await p.keyboard.press(key);
      assert.equal(await focused(p), id, `${key} went elsewhere`);
      assert.deepEqual(await tabs(), now, key);
      assert.equal(await p.locator("#ms-panel[role=tabpanel]").getAttribute("aria-labelledby"), id);
    }
    await p.locator("#ms-found-list").tap();
    assert.equal(await focused(p), "ms-title", "the finger's place was lost");
    assert.deepEqual(await tabs(), ["ms-up false 0 ms-panel", "ms-all false -1 ms-panel"]);
    await done(p);
  }
  say("the two views are tabs: one stop, arrows, Home and End");

  {
    const p = await visit(browser, { iso: DAY });
    await open(p);
    assert.equal(await p.locator("#ms-red").getAttribute("aria-pressed"), "false");
    assert.match(await p.locator("#messier .sc-when").innerText(), /when it gets dark/);
    // Planned from the afternoon, the best sight of winter is not left out.
    assert.match(await p.locator("#ms-42").innerText(), /Well up from \d+:\d\d pm/);
    await p.locator("#ms-45").tap();
    assert.equal(await p.locator("#ms-show").count(), 0, "no pointing by day");
    await done(p);

    const moon = await visit(browser, { iso: MOON });
    await open(moon);
    assert.match(await moon.locator("#messier .fi-body").innerText(), /The Moon is bright/);
    await done(moon);

    const june = await visit(browser, { iso: JUNE, station: NORTH });
    await open(june);
    assert.match(await june.locator("#messier .fi-body").innerText(), /does not get dark here tonight. Dark nights come back around August \d+/);
    await june.locator("#ms-all").tap();
    assert.equal(await june.locator("#messier .ms-row").count(), 110);
    await done(june);

    const lost = await visit(browser, { station: null });
    await open(lost);
    await lost.locator("#ms-place").tap();
    assert.equal(await lost.locator("#messier").evaluate((d) => d.open), false, "the list must make way for choosing a place");
    await done(lost);
  }
  say("by day, under a bright Moon, with no dark and with no place it says so");

  {
    const p = await visit(browser);
    await p.locator("#bar [data-go=scope]").tap();
    await p.locator("#sc-hand").tap();
    await p.locator("#sc-flat").tap();
    await p.locator("#sc-next").tap();
    await p.locator("#sc-messier").tap();
    assert(await p.locator("#messier").evaluate((d) => d.open && d.classList.contains("red")));
    await p.locator("#ms-red").tap();
    await p.locator("#ms-close").tap();
    await p.waitForFunction(() => document.activeElement?.id === "sc-messier");
    assert.equal(await p.locator("#scope").evaluate((d) => d.classList.contains("red")), false, "the two screens disagree about the light");
    await done(p);
  }
  {
    // With no dark tonight the last page still leads to the list, and back.
    const p = await visit(browser, { iso: JUNE, station: NORTH });
    await p.locator("#bar [data-go=scope]").tap();
    await p.locator("#sc-hand").tap();
    await p.locator("#sc-flat").tap();
    await p.locator("#sc-next").tap();
    await p.locator("#sc-messier").tap({ timeout: 4000 });
    assert.match(await p.locator("#messier .fi-body").innerText(), /does not get dark here tonight/);
    await p.locator("#ms-close").tap();
    await p.waitForFunction(() => document.activeElement?.id === "sc-messier");
    await done(p);
  }
  // From a guess, through both screens, to a place: nothing may be left on top of
  // the fields, and a chosen town comes back to the list.
  for (const exact of [true, false]) {
    const p = await visit(browser, { station: null });
    await p.locator("#bar [data-go=scope]").tap();
    await p.locator("#sc-hand").tap();
    await p.locator("#sc-flat").tap();
    await p.locator("#sc-place-yes").tap();
    await p.locator("#sc-next").tap();
    await p.locator("#sc-messier").tap();
    await p.locator("#ms-place").tap();
    if (exact) {
      await p.locator("#pl-exact").tap();
      assert.equal(await p.locator("dialog[open]").count(), 0, "a screen was left standing over the coordinates");
      await p.locator("#lat-in").tap();
      await p.locator("#lat-in").fill("39.74");
      assert.equal(await p.locator("#lat-in").inputValue(), "39.74");
      assert.equal(await focused(p), "lat-in", "the coordinates cannot be typed in");
    } else {
      await p.locator("#pl-in").fill("Denver");
      await p.locator("#pl-list button").first().tap();
      await p.waitForFunction(() => document.getElementById("messier").open);
      assert.equal(await p.locator("#ms-place").count(), 0, "the place was chosen, and it still asks");
    }
    await done(p);
  }
  say("opened from Set up my telescope and back, in the same light");

  {
    // The long way round: a guess with a name, one object, Find it, a place.
    const p = await visit(browser, { station: null });
    await open(p);
    await p.locator("#messier .ms-row").first().tap();
    await p.locator("#ms-show").tap();
    await p.locator("#findit button", { hasText: "Set my location" }).tap();
    await p.locator("#pl-exact").tap();
    assert.equal(await p.locator("dialog[open]").count(), 0, "the list was left standing over the coordinates");
    await p.locator("#lat-in").tap();
    await p.locator("#lat-in").fill("39.74");
    assert.equal(await focused(p), "lat-in", "the coordinates cannot be typed in");
    await done(p);
  }
  {
    // The same way round to a town: the sky underneath is that town's at once.
    const p = await visit(browser, { station: null });
    await open(p);
    await p.locator("#messier .ms-row").first().tap();
    const where = () => p.locator("#messier .sc-card .fi-where").innerText(), before = await where();
    await p.locator("#ms-show").tap();
    await p.locator("#findit button", { hasText: "Set my location" }).tap();
    await p.locator("#pl-in").fill("Honolulu");
    await p.locator("#pl-list button").first().tap();
    await p.waitForFunction(() => !document.getElementById("place").open);
    await p.waitForTimeout(300);
    assert.notEqual(await p.locator("#messier .sc-card").innerText().catch(() => ""), "", "the list did not wait");
    assert.equal(await p.locator("#messier .sc-card .fi-where", { hasText: before }).count(), 0, "it still shows the sky of the guess");
    await done(p);
  }
  say("from the list through Find it to exact coordinates, with nothing left on top");
  await browser.close();
}
console.log("messier: all good");
