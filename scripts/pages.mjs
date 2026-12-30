// The pages round the front door: choosing a place, Stars, Moon and planets,
// More, and the end of the walk where a night is kept.
// ENGINE=chromium|webkit node scripts/pages.mjs <url> [folder for pictures]
// Nothing is cut off, no type is under 17px and no button under 46px; a kept
// night comes back; an invitation carries no place; a link has its picture.
// A worker that keeps a copy on the device would answer before the network this pretends to be, so none is let in.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const playwright = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = process.argv[2] ?? "http://127.0.0.1:4173/", out = process.argv[3] ?? "";
const NIGHT = "2026-12-23T03:30:00Z", DAY = "2026-12-22T18:00:00Z";
const HOME = { lat: 32.65, lon: -97.38, tz: "America/Chicago", city: "Fort Worth, Texas, US" };
const SIZES = [[320, 568], [390, 780], [844, 390], [820, 1180]];
const errors = [];

/** Six pages at a time: more than that, and a slow computer fails what the app does not. */
let open = 0;
async function visit(browser, [width, height], iso, station = HOME) {
  while (open >= 6) await new Promise((r) => setTimeout(r, 50));
  open++;
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: true, timezoneId: "America/Chicago" });
  c.once("close", () => { open--; });
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(([from, s]) => {
    const by = from - Date.now(), Real = Date;
    globalThis.Date = class extends Real {
      constructor(...a) { if (a.length === 0) super(Real.now() + by + (globalThis.__later ?? 0)); else super(...a); }
      static now() { return Real.now() + by + (globalThis.__later ?? 0); }
    };
    if (s && !localStorage.getItem("day4-observatory.station")) localStorage.setItem("day4-observatory.station", JSON.stringify(s));
    globalThis.__sent = [];
    Object.defineProperty(navigator, "share", { configurable: true, value: async (d) => { globalThis.__sent.push(d); } });
  }, [Date.parse(iso), station]);
  await p.goto(url, { waitUntil: "networkidle" });
  return p;
}
async function sound(p, root, name) {
  if (out) await p.screenshot({ path: `${out}/${name}.png` });
  assert.deepEqual(await p.evaluate((sel) => {
    const bad = [], box = document.querySelector(sel);
    if (box.scrollWidth > box.clientWidth + 1) bad.push("runs off its side");
    for (const e of box.querySelectorAll("*")) {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || e.closest("svg")) continue;
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== "");
      if (own && parseFloat(getComputedStyle(e).fontSize) < 17) bad.push(`small type "${e.textContent}"`);
      if (own && !e.closest("#home-names") && (r.left < -1 || r.right > innerWidth + 1)) bad.push(`cut "${e.textContent}"`);
      if (e.tagName === "BUTTON" && r.height < 46) bad.push(`small button "${e.textContent}" ${r.height}`);
    }
    return bad;
  }, root), [], name);
}
const go = async (p, to) => {
  await p.locator(`#bar [data-go=${to === "day4" ? "more" : to}]`).tap();
  if (to === "day4") await p.locator("#pg-clock").tap(); // the instrument opens from More (DEC-084)
};
const text = (p, s) => p.locator(s).innerText();

const engine = process.env.ENGINE ?? "chromium";
const browser = await playwright[engine].launch();
try {
  await Promise.all([
    ...SIZES.map(async (size) => {
      const p = await visit(browser, size, NIGHT), tag = `${engine}-${size[0]}`;
      await sound(p, "#home", `${tag}-home`);
      for (const [to, title] of [["stars", "Stars tonight"], ["planets", "Moon and planets"], ["more", "More"]]) {
        await go(p, to);
        assert.equal(await text(p, "#pg-title"), title);
        await sound(p, "#page", `${tag}-${to}`);
      }
      await p.locator("#pg-place").tap();
      await sound(p, "#place", `${tag}-place`);
      await p.context().close();
    }),
    (async () => { // the walk's end, kept, told on, remembered and forgotten
      const p = await visit(browser, [390, 780], NIGHT);
      await p.locator("#home-go").tap();
      const shown = new Set();
      for (let i = 0; i < 9 && !(await p.locator("#exp-saw").count()); i++) {
        await p.locator("#exp-next").tap();
        if (await p.locator("#exp-look").count() || await p.locator(".exp-look").count()) shown.add((await text(p, "#exp-title")).replace(/^The /, "the "));
      }
      // Two hours looking up with this screen open: the plan has moved on since.
      await p.evaluate(() => { globalThis.__later = 2 * 3_600_000; });
      await p.waitForTimeout(1500);
      await p.locator("#exp-saw").tap();
      const told = await p.locator("#exp-title ~ .exp-note, .exp-kept .exp-note").first().innerText();
      for (const name of shown) assert(told.includes(name), `kept "${told}", but the walk showed ${name}`);
      assert(shown.size > 1);
      assert.equal(await text(p, "#exp-title"), "This night is kept.");
      await sound(p, "#experience", `${engine}-kept`);
      await p.locator("#exp-invite").tap();
      const [sent] = await p.evaluate(() => globalThis.__sent);
      assert.equal(sent.url, new URL(url).origin + new URL(url).pathname);
      assert(!JSON.stringify(sent).includes("Fort Worth"), "an invitation names no place");
      await p.locator("#exp-next").tap();
      await p.waitForFunction(() => document.getElementById("home-line").textContent === "You have looked up on 1 night.");
      await p.reload({ waitUntil: "networkidle" });
      await go(p, "more");
      assert.match(await text(p, ".pg-nights"), /December 22, 2026\s+The Moon/);
      await p.locator("#pg-forget").tap();
      assert.equal(await p.locator(".pg-nights li").count(), 1, "one tap forgets nothing");
      await p.locator("#pg-forget").tap();
      assert.equal(await p.locator(".pg-nights").count(), 0);
      assert.equal(await p.evaluate(() => localStorage.getItem("day4.nights")), null);
      await go(p, "stars");
      await p.locator(".pg-sky").first().tap();
      assert(await p.locator("#findit").evaluate((d) => d.open), "Show me where opens Find it");
      await p.context().close();
    })(),
    ...[[390, 780], [320, 568]].map(async (size) => { // the ways on are in reach without scrolling, and all of a row finds its star
      const p = await visit(browser, size, NIGHT);
      for (const [to, ids] of [["stars", ["pg-messier", "pg-all"]], ["planets", ["pg-all"]], ["more", ["pg-invite", "pg-clock", "pg-keepsake", "pg-place"]]]) {
        await go(p, to);
        const low = await p.evaluate((all) => {
          const bar = document.getElementById("bar").getBoundingClientRect().top;
          return all.filter((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.top + 48 > bar || !document.querySelector(`#${id} :is(svg,canvas)`); });
        }, ids);
        assert.deepEqual(low, [], `${to}: a way on is out of reach or has no picture`);
      }
      // Tonight's stars are pictures of themselves, with one short line, and the first are in sight.
      await go(p, "stars");
      await p.waitForFunction(() => document.querySelector(".pg-sky"));
      const cards = await p.evaluate(() => {
        const bar = document.getElementById("bar").getBoundingClientRect().top;
        return [...document.querySelectorAll(".pg-sky")].map((b) => {
          const c = b.querySelector("canvas"), r = c.getBoundingClientRect(), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
          let ink = 0;
          for (let i = 3; i < d.length; i += 4) if (d[i] > 0) ink++;
          return { ink, wide: r.width / innerWidth, seen: r.top + r.height * 0.6 < bar, words: b.innerText.length };
        });
      });
      assert(cards.length > 3 && cards.every((c) => c.ink > 200 && c.wide > 0.38 && c.words < 60), JSON.stringify(cards));
      assert(cards.filter((c) => c.seen).length >= 2, "none of tonight's stars can be seen without scrolling");
      await go(p, "planets");
      await p.waitForFunction(() => document.querySelector(".pg-row h3"));
      const name = await text(p, ".pg-row h3 >> nth=0");
      await p.locator(".pg-row h3").first().evaluate((e) => e.scrollIntoView({ block: "center" }));
      const at = await p.locator(".pg-row h3").first().boundingBox();
      await p.touchscreen.tap(at.x + 12, at.y + at.height / 2);
      assert(await p.locator("#findit").evaluate((d) => d.open), "touching the row did nothing");
      assert.equal(await text(p, "#fi-title"), name);
      await p.context().close();
    }),
    (async () => { // one gold button to a screen, a centimetre tall, and it goes down under a thumb
      const p = await visit(browser, [390, 780], NIGHT);
      const gold = (root) => p.evaluate((r) => [...document.querySelectorAll(`${r} button`)].filter((b) => b.getClientRects().length > 0 && getComputedStyle(b).backgroundColor === "rgb(240, 179, 16)").map((b) => b.id || b.textContent.trim()), root);
      const low = (root, sel) => p.evaluate(([r, s]) => [...document.querySelectorAll(`${r} :is(${s})`)].filter((b) => b.getClientRects().length > 0 && b.offsetHeight < 60).map((b) => `${b.textContent} ${b.offsetHeight}`), [root, sel]);
      assert.deepEqual(await gold("#home"), ["home-camera"]);
      assert.deepEqual(await low("#home", "#home-ground button"), []);
      await p.locator("#home-names button").nth(1).tap();
      assert.deepEqual(await gold("#home"), ["home-go"], "what was picked has its own way on, and it is the main one");
      const cam = p.locator("#home-camera"), box = await cam.boundingBox();
      const look = () => cam.evaluate((b) => { const s = getComputedStyle(b); return [s.backgroundColor, s.boxShadow].join(); });
      const up = await look();
      await p.mouse.move(box.x + 40, box.y + 20);
      await p.mouse.down();
      await p.waitForTimeout(200);
      assert.notEqual(await look(), up, "pressed, it looks the same");
      await p.mouse.move(5, 300);
      await p.mouse.up();
      await go2("#home-go", "#findit");
      async function go2(open, root) {
        await p.locator(open).tap();
        await p.waitForFunction((r) => document.querySelector(r).open, root);
        assert((await gold(root)).length <= 1, `${root}: more than one main button`);
        assert.deepEqual(await low(root, ".fi-go,.fi-quiet,.exp-go,.exp-quiet"), []);
        await p.evaluate((r) => document.querySelector(r).close(), root);
      }
      await go2("#home-place", "#place");
      await go(p, "day4"); // the instrument's buttons are of the same family
      assert.deepEqual(await gold("body > header, main"), ["findit-open"]);
      const odd = await p.evaluate(() => [...document.querySelectorAll(".stepper button,.rail-acts button,.bay .jump,#darkened-open")].filter((b) => {
        const s = getComputedStyle(b);
        return s.backgroundColor !== "rgb(24, 52, 92)" || !/Cormorant/.test(s.fontFamily) || parseFloat(s.fontSize) < 16;
      }).map((b) => b.id || b.textContent));
      assert.deepEqual(odd, [], "buttons of another family on the sky clock");
      await p.locator('[aria-label="Forward one hour"]').first().tap();
      assert((await gold("main")).includes("now"), "away from the present, the way back is not the main one");
      await p.locator("#now").tap();
      await go(p, "scope");
      await p.locator("#sc-hand").tap();
      await p.locator("#sc-flat").tap();
      assert.deepEqual(await low("#scope", ".fi-go,.fi-quiet"), []);
      await p.context().close();
    })(),
    ...[[390, 844, 60], [820, 1180, 60], [320, 568, 50]].map(async ([w, h, tall]) => { // the sky clock's too, and each can be read however it stands
      const p = await visit(browser, [w, h], NIGHT);
      await go(p, "stars");
      await p.locator(".pg-sky").nth(3).waitFor();
      assert.equal(await p.evaluate(() => new Set([...document.querySelectorAll(".pg-sky")].map((b) => Math.round(b.getBoundingClientRect().left))).size), 2, "the stars are not two to a row");
      await go(p, "day4");
      const bad = (sel) => p.evaluate(([s, t]) => {
        const light = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        return [...document.querySelectorAll(s)].filter((b) => b.getClientRects().length > 0).flatMap((b) => {
          const c = getComputedStyle(b), [x, y] = [light(c.color), light(c.backgroundColor)].sort((m, n) => n - m), k = (x + 0.05) / (y + 0.05);
          return k < 4.5 || b.offsetHeight < t ? [`${b.id || b.textContent} ${b.offsetHeight}px ${k.toFixed(1)}:1`] : [];
        });
      }, [sel, tall]);
      const clock = "#findit-open,.stepper button,.rail-acts button,.bay .jump,.ptimes .jump,#darkened-open,:is(.stationbar,.sites,.observing,#share,#view-options) button:not([id$=-close])";
      assert.deepEqual(await bad(clock), [], "the sky clock as it opens");
      await p.locator('[aria-label="Forward one hour"]').first().tap();
      assert.deepEqual(await bad(clock), [], "away from the present");
      for (const id of ["#freeze", "#time-toggle", "#observing-toggle"]) {
        await p.locator(id).tap();
        assert.deepEqual(await bad(clock), [], `${id} pressed`);
      }
      // The notice that something failed is of the family too; it is only looked at here.
      await p.evaluate(() => { for (const id of ["trouble", "trouble-report"]) document.getElementById(id).hidden = false; });
      assert.deepEqual(await bad(".trouble button"), [], "the notice that something failed");
      for (const id of ["#station", "#orbit-open", "#earth-open"]) {
        await p.locator(id).evaluate((b) => b.click());
        assert.deepEqual(await bad(clock), [], `${id} open`);
        await p.evaluate(() => document.querySelector("dialog[open]")?.close());
      }
      await p.context().close();
    }),
    ...[[390, 844, 60], [320, 568, 50]].map(async ([w, h, tall]) => { // and so is every button that acts, whatever it looks like
      const p = await visit(browser, [w, h], NIGHT);
      const low = (sel) => p.evaluate(([s, t]) => [...document.querySelectorAll(s)].filter((b) => b.getClientRects().length > 0 && b.offsetHeight < t).map((b) => `${b.textContent} ${b.offsetHeight}`), [sel, tall]);
      const acts = "button:not(.fi-toggle,.fi-head *,.ks-close)";
      await p.locator("#home-place").tap();
      await p.locator("#pl-exact").waitFor();
      assert.deepEqual(await low(`#place ${acts}`), []);
      await p.locator("#place").evaluate((d) => d.close());
      // Find it shows these two only with a compass; their height is set all the same.
      assert.deepEqual(await p.evaluate(() => ["fi-no", "fi-line"].map((id) => getComputedStyle(document.getElementById(id)).minHeight)), [`${tall}px`, `${tall}px`]);
      await p.locator("#keepsake-open").evaluate((b) => b.click());
      await p.locator("#ks-place").fill("Fort Worth");
      await p.locator(".ks-hits button").first().waitFor();
      assert.deepEqual(await low(`.keepsake ${acts}`), []);
      await p.context().close();
    }),
    (async () => { // by day, from a guess, a ZIP code brings its own sky
      const p = await visit(browser, [390, 780], DAY, null);
      assert.equal(await text(p, "#home-place-name"), "Near Chicago?");
      await go(p, "planets");
      assert.match(await text(p, ".pg-line"), /What you can see at .* near Chicago/);
      // By day nothing is pointed at: the sky as it will stand is shown, and what time that is.
      await p.evaluate(() => { globalThis.__asked = 0; const add = globalThis.addEventListener; globalThis.addEventListener = function (t, ...a) { if (/^device/.test(t)) globalThis.__asked++; return add.call(this, t, ...a); }; });
      await go(p, "stars");
      await p.locator(".pg-sky").first().tap();
      assert.match(await text(p, ".fi-words"), /^At \d+:\d\d [ap]m, look /);
      assert.equal(await p.evaluate(() => globalThis.__asked), 0, "a picture of later asked for the sensors");
      // An evening sky and not midnight's: over the hill it still has the light of dusk.
      const dusk = () => p.locator("#findit .fi-sky").evaluate((c) => {
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        return Math.max(...Array.from({ length: Math.floor(c.height * 0.9) }, (_, y) => { const i = (y * c.width + 4) * 4; return d[i] + d[i + 1] + d[i + 2]; }));
      });
      await p.waitForTimeout(400);
      if (out) await p.screenshot({ path: `${out}/${engine}-later.png` });
      assert(await dusk() > 350, `the evening is painted as deep night: ${await dusk()}`);
      // Put away while it twinkles, once its stars are lit, nothing goes on being drawn.
      await p.waitForTimeout(1600);
      assert.equal(await p.evaluate(async () => {
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
        const ask = globalThis.requestAnimationFrame;
        let asked = 0;
        globalThis.requestAnimationFrame = (f) => { asked++; return ask(f); };
        await new Promise((r) => setTimeout(r, 500));
        globalThis.requestAnimationFrame = ask;
        delete document.hidden;
        delete document.visibilityState;
        document.dispatchEvent(new Event("visibilitychange"));
        return asked;
      }), 0, "drawn for nobody");
      await p.locator("#fi-main").tap();
      assert.equal(await p.locator("#findit").evaluate((d) => d.open), false);
      await go(p, "home");
      await p.locator("#home-place").tap();
      await p.locator("#pl-in").fill("76133");
      await p.locator("#pl-list button").first().tap();
      await p.waitForFunction(() => !document.getElementById("place").open);
      assert.equal(await text(p, "#home-place-name"), "Fort Worth");
      await p.context().close();
    })(),
    (async () => { // a page brought up to date keeps the keyboard's place
      const p = await visit(browser, [390, 780], NIGHT);
      await go(p, "stars");
      const name = await p.evaluate(() => {
        const b = [...document.querySelectorAll("#page button")].at(-1);
        b.dataset.old = "";
        b.focus();
        globalThis.__later = 6 * 60_000;
        return b.getAttribute("aria-label") ?? b.textContent;
      });
      await p.waitForFunction(() => document.querySelector("#page [data-old]") === null, null, { timeout: 70_000 });
      assert.equal(await p.evaluate(() => document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent), name);
      await p.context().close();
    })(),
    (async () => { // what was found stays as it was found, however long it is looked at
      const p = await visit(browser, [390, 780], NIGHT);
      await p.emulateMedia({ reducedMotion: "reduce" });
      await go(p, "planets");
      await p.locator(".pg-show").first().tap();
      await p.locator("#fi-main", { hasText: "I see" }).tap();
      await p.waitForFunction(() => document.querySelector("#findit .fi-words").textContent === "You found it.");
      await p.waitForTimeout(1300);
      const picture = () => p.locator("#findit .fi-sky").evaluate((c) => c.toDataURL());
      const then = await picture();
      await p.evaluate(() => { globalThis.__later = 3 * 3_600_000; });
      await p.waitForTimeout(2500);
      assert(await picture() === then, "the sky moved on from what was found in it");
      await p.context().close();
    })(),
    (async () => { // a star that has moved is still the same star to a keyboard
      const p = await visit(browser, [390, 780], NIGHT);
      await go(p, "stars");
      const held = () => p.evaluate(() => [...document.activeElement.querySelectorAll("b,.pg-words span")].map((e) => e.textContent));
      await p.locator(".pg-sky", { hasText: "Orion" }).focus();
      const [name, where] = await held();
      await p.evaluate(() => { globalThis.__later = 2 * 3_600_000; });
      await p.waitForFunction((w) => ![...document.querySelectorAll(".pg-sky")].some((b) => b.textContent === w), name + where, { timeout: 70_000 });
      const [still, now] = await held();
      assert.equal(still, name, "the keyboard lost its star");
      assert.notEqual(now, where);
      await p.context().close();
    })(),
    (async () => { // a minute passing leaves the sky where a hand turned it
      const p = await visit(browser, [390, 780], NIGHT);
      const box = await p.locator("#home-sky").boundingBox(), y = box.y + 300;
      await p.mouse.move(300, y);
      await p.mouse.down();
      await p.mouse.move(120, y, { steps: 6 });
      await p.mouse.up();
      const looking = () => p.evaluate(() => document.getElementById("home").classList.contains("looking"));
      assert.equal(await looking(), true);
      await p.evaluate(() => { globalThis.__later = 2 * 60_000; document.dispatchEvent(new Event("visibilitychange")); });
      assert.equal(await looking(), true, "a minute passed, and the sky swung back");
      await p.mouse.click(120, y - 200);
      await p.context().close();
    })(),
    ...SIZES.map(async (size) => { // two ways on; the sky is painted once and touched up; left alone it rests
      const p = await visit(browser, size, NIGHT);
      assert.equal((await p.locator(".home-acts button").allInnerTexts()).map((w) => w.trim()).join(", "), "Use camera, Begin tonight");
      await p.evaluate(() => {
        const real = performance.now.bind(performance), g = CanvasRenderingContext2D.prototype, clear = g.clearRect, copy = g.drawImage;
        performance.now = () => globalThis.__still ?? real() + (globalThis.__gone ?? 0);
        globalThis.__painted = { whole: 0, part: 0 };
        // Only the kept canvases carry the sky; on the page it is copied, whole or in parts.
        g.drawImage = function (...a) {
          if (this.canvas.id === "home-sky" && a[0] instanceof HTMLCanvasElement && a.length === 9) globalThis.__painted.part++;
          return copy.apply(this, a);
        };
        g.createPattern = new Proxy(g.createPattern, { apply: (f, me, a) => { if (me.canvas.width === document.getElementById("home-sky").width) globalThis.__painted.whole++; return f.apply(me, a); } });
      });
      await p.waitForTimeout(7000); // nightfall is over
      const off = await p.evaluate(async () => {
        const c = document.getElementById("home-sky"), g = c.getContext("2d"), wait = (n) => new Promise((r) => setTimeout(r, n));
        const look = () => g.getImageData(0, 0, c.width, c.height).data;
        globalThis.__painted = { whole: 0, part: 0 };
        await wait(500);
        globalThis.__still = performance.now();
        await wait(500);
        const touched = look(), idle = globalThis.__painted;
        globalThis.__painted = { whole: 0, part: 0 };
        document.dispatchEvent(new Event("visibilitychange")); // which paints all of it again
        await wait(500);
        const whole = look();
        let most = 0;
        for (let i = 0; i < whole.length; i++) most = Math.max(most, Math.abs(whole[i] - touched[i]));
        globalThis.__still = undefined;
        return { most, idle, again: globalThis.__painted.whole };
      });
      assert(off.idle.part > 0, "nothing twinkled");
      assert.equal(off.idle.whole, 0, "a twinkle painted the whole sky again");
      assert(off.again > 0, "the whole sky was not painted to compare with");
      assert(off.most <= 6, `the touched-up sky is ${off.most} from the whole one`);
      const parts = () => p.evaluate(async () => { const was = globalThis.__painted.part; await new Promise((r) => setTimeout(r, 900)); return globalThis.__painted.part - was; });
      await p.evaluate(() => { globalThis.__gone = 31_000; });
      await p.waitForTimeout(400);
      assert.equal(await parts(), 0, "a sky left alone went on painting");
      await p.touchscreen.tap(12, 12);
      await p.waitForTimeout(1500); // it may turn the sky, which paints it whole
      assert(await parts() > 0, "a touch did not wake the sky");
      await p.context().close();
    }),
    (async () => { // before any of the app has come, the right screen is already there
      for (const [hash, front] of [["", true], ["#sky=1&", false]]) {
        const p = await (await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 780 } })).newPage();
        await p.route(/\.js(\?|$)/, (r) => r.abort());
        await p.goto(new URL(hash, url).href, { waitUntil: "domcontentloaded" });
        const seen = await p.evaluate(() => ["#home-go", "body > header"].map((s) => document.querySelector(s).getClientRects().length > 0));
        assert.deepEqual(seen, [front, !front], `${hash || "the front door"}: the wrong screen shows while the app loads`);
        await p.waitForFunction(() => [...document.images].some((i) => i.getClientRects().length > 0 && i.naturalWidth > 0));
        const wide = await p.evaluate(() => [...document.images].map((i) => i.naturalWidth).filter((w) => w > 800));
        assert.deepEqual(wide, [], "a picture far larger than its place on the page");
        const [shape, own] = await p.evaluate(() => {
          const i = [...document.images].find((x) => x.getClientRects().length > 0), r = i.getBoundingClientRect();
          return [r.width / r.height, i.naturalWidth / i.naturalHeight];
        });
        assert(Math.abs(shape - own) < 0.05, `${hash || "the front door"}: the logo is stretched, ${shape} for ${own}`);
        await p.context().close();
      }
    })(),
    (async () => { // of the instrument's three views only the open one is painted, and each opens up to date
      const p = await visit(browser, [390, 780], NIGHT);
      await p.evaluate(() => {
        const g = CanvasRenderingContext2D.prototype, clear = g.clearRect;
        globalThis.__cleared = {};
        g.clearRect = function (...a) { globalThis.__cleared[this.canvas.id] = (globalThis.__cleared[this.canvas.id] ?? 0) + 1; return clear.apply(this, a); };
      });
      await go(p, "day4");
      const open = async (tab) => { await p.locator(`#tab-${tab}`).tap(); await p.waitForTimeout(400); };
      const painted = () => p.evaluate(async () => {
        globalThis.__cleared = {};
        await new Promise((r) => setTimeout(r, 2300));
        return ["sky", "chart"].map((id) => (globalThis.__cleared[id] ?? 0) > 0);
      });
      const list = () => p.locator("#planets-list").evaluate((e) => e.textContent);
      await open("constellations");
      assert.deepEqual(await painted(), [false, true], "Constellations: the dial, then the chart");
      await open("planets");
      const before = await list();
      assert.notEqual(before, "");
      await open("day4");
      assert.deepEqual(await painted(), [true, false], "Stargazer: the dial, then the chart");
      for (let i = 0; i < 5; i++) await p.locator('[aria-label="Forward one hour"]').first().evaluate((b) => b.click());
      assert.equal(await list(), before, "the hidden planets were written again");
      await p.locator("#tab-planets").tap();
      assert.notEqual(await list(), before, "Planets opened on an old hour");
      await p.context().close();
    })(),
    (async () => { // hidden, the instrument is not worked out; opened, it is up to date
      const p = await visit(browser, [390, 780], NIGHT);
      await go(p, "day4");
      const said = () => p.evaluate(() => document.getElementById("timeline").textContent);
      const before = await said();
      await go(p, "home");
      await p.evaluate(() => { globalThis.__later = 26 * 3_600_000; });
      await p.waitForTimeout(1500);
      assert.equal(await said(), before, "the hidden instrument was still being worked out");
      await go(p, "day4");
      assert.notEqual(await said(), before, "the instrument opened on an old moment");
      await p.context().close();
    })(),
    (async () => { // a device that will not save the night does not say it is kept
      const p = await visit(browser, [320, 568], NIGHT);
      await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
      await p.locator("#home-go").tap();
      for (let i = 0; i < 9 && !(await p.locator("#exp-saw").count()); i++) await p.locator("#exp-next").tap();
      await p.locator("#exp-saw").tap();
      assert.equal(await text(p, "#exp-title"), "You looked up tonight.");
      assert.match(await text(p, ".exp-kept .exp-line"), /could not save it/);
      await sound(p, "#experience", `${engine}-320-unsaved`);
      await p.context().close();
    })(),
    (async () => { // what is typed into the place sheet asks no font maker for its alphabet
      const p = await visit(browser, [390, 780], NIGHT);
      await p.locator("#home-place").tap();
      const asked = [];
      p.on("request", (r) => { if (!r.url().startsWith(url)) asked.push(r.url()); });
      for (const typed of ["Łódź", "Đà Nẵng", "Москва"]) { await p.locator("#pl-in").fill(typed); await p.waitForTimeout(400); }
      assert.deepEqual(asked, [], "typing a place told somebody else what alphabet it was in");
      await p.context().close();
    })(),
    ...SIZES.map(async (size) => { // Telescope is in the bar, over whatever was open, and gives it back
      const p = await visit(browser, size, NIGHT);
      // As it stands before the web font comes: the words must fit in either.
      await p.addStyleTag({ content: "#bar button{font-family:Georgia,serif}" });
      assert.equal((await p.locator("#bar button").allInnerTexts()).map((w) => w.trim()).join(" "), "Tonight Telescope Stars Planets More");
      const tight = await p.evaluate(() => {
        const at = [...document.querySelectorAll("#bar button")].map((b) => {
          const r = document.createRange();
          r.selectNodeContents(b.lastChild);
          const word = r.getBoundingClientRect(), own = b.getBoundingClientRect();
          return { word: b.textContent.trim(), left: word.left, right: word.right, in: word.left >= own.left - 0.5 && word.right <= own.right + 0.5 && own.right <= innerWidth + 0.5, height: own.height };
        });
        return at.filter((b, i) => !b.in || b.height < 46 || (i > 0 && b.left - at[i - 1].right < 5)).map((b) => JSON.stringify({ ...b, fonts: document.fonts.status, wide: innerWidth }));
      });
      assert.deepEqual(tight, [], "words in the bar run together or off it");
      await p.evaluate(() => [...document.querySelectorAll("style")].at(-1).remove());
      const here = () => p.locator("#bar [aria-current=page]").getAttribute("data-go");
      for (const from of ["home", "stars", "more"]) {
        await go(p, from);
        await go(p, "scope");
        assert(await p.locator("#scope").evaluate((d) => d.open), `${from}: Telescope did not open`);
        await p.locator("#sc-close").tap();
        assert.equal(await here(), from, "closing the telescope lost the page under it");
      }
      // By keyboard; Safari gives a tapped button no focus to come back to.
      await p.locator("#bar [data-go=scope]").press("Enter");
      await p.locator("#sc-close").press("Enter");
      assert.equal(await p.evaluate(() => document.activeElement.dataset.go), "scope", "focus did not come back");
      await go(p, "day4");
      const before = await text(p, "#station");
      await p.evaluate(() => document.querySelector("#freeze").click());
      assert.equal(await p.locator("#freeze").getAttribute("aria-pressed"), "true");
      await p.evaluate(() => document.querySelector("#earth-open").click());
      await p.locator("#earth-lat").press("End");
      await p.locator("#earth-preview").tap();
      assert.notEqual(await text(p, "#station"), before);
      await go(p, "scope");
      // Find it, from there, points at the sky as it is: a held clock would refuse it.
      await p.locator("#sc-computer").tap();
      await p.locator("#sc-flat").tap();
      while (!(await p.locator("#sc-show-0").count())) await p.locator("#sc-next").tap();
      await p.locator("#sc-show-0").tap();
      assert.doesNotMatch(await text(p, "#findit"), /another time/, "Telescope could not point: the clock was still held");
      await p.locator("#fi-close").tap();
      await p.locator("#sc-close").tap();
      assert.equal(await p.locator("#freeze").getAttribute("aria-pressed"), "false");
      assert.equal(await text(p, "#station"), before, "telescope numbers were for a place only tried on the map");
      await p.context().close();
    }),
    ...SIZES.map(async (size) => { // the instrument keeps its tabs, and a tried place never guides a phone
      const p = await visit(browser, size, NIGHT);
      const here = () => p.locator("#bar [aria-current=page]").getAttribute("data-go");
      await go(p, "day4");
      for (const [tab, place] of [["constellations", "stars"], ["planets", "planets"], ["day4", "more"]]) {
        await p.locator(`#tab-${tab}`).tap();
        assert.equal(await p.locator(`#tab-${tab}`).getAttribute("aria-selected"), "true");
        assert.equal(await here(), place, "the bar and the tabs disagree");
      }
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(wide <= 0, `the instrument runs ${wide}px off the side`);
      const before = await text(p, "#station");
      const tryPlace = async () => {
        await p.evaluate(() => document.querySelector("#earth-open").click());
        await p.locator("#earth-lat").press("End");
        await p.locator("#earth-preview").tap();
        assert.notEqual(await text(p, "#station"), before);
      };
      await tryPlace();
      await p.evaluate(() => document.querySelector("#findit-open").click());
      assert.equal(await p.locator("dialog[open]").count(), 0, "a phone was guided for a place only tried on the map");
      assert.match(await text(p, "#preview-context"), /Keep it or revert first/);
      assert.equal(await p.evaluate(() => document.activeElement.id), "preview-revert");
      await p.locator("#preview-revert").tap();
      assert.equal(await text(p, "#station"), before);
      await p.evaluate(() => document.querySelector("#findit-open").click());
      assert.equal(await p.locator("dialog[open]").count(), 1);
      await p.keyboard.press("Escape");
      await tryPlace(); // leaving the instrument lets the tried place go
      await go(p, "home");
      assert.equal(await text(p, "#home-place-name"), "Fort Worth");
      await go(p, "day4");
      assert.equal(await text(p, "#station"), before);
      assert(await p.locator("#preview-banner").isHidden());
      await p.context().close();
    }),
    (async () => { // the picture a shared link shows
      const html = await (await fetch(url)).text();
      assert.match(html, /property="og:image" content="https:\/\/[^"]+\/share\.jpg"/);
      const r = await fetch(new URL("share.jpg", url));
      assert.equal(r.headers.get("content-type"), "image/jpeg");
      assert((await r.arrayBuffer()).byteLength < 300_000);
    })(),
  ]);
  assert.deepEqual(errors, []);
  console.log(`pages: ${engine} all good`);
} finally { await browser.close(); }
