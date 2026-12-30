// The dial's words as the browser really paints them (DEC-073, DEC-075).
// labels.test.ts keeps the words' boxes apart; this checks that the ink stays
// in those boxes, with the web font and with whatever stands in for it.
// usage: node scripts/dial-words.mjs [http://127.0.0.1:4173/]
// A worker that keeps a copy on the device would answer before the network this pretends to be, so none is let in.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { onClock } from "./instrument.mjs";

const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(["localhost", "127.0.0.1"].includes(url.hostname), "drive a local preview only");

const source = readFileSync(new URL("../web/src/ui/labels.ts", import.meta.url), "utf8");
const table = /const EM[^=]*= \{([^}]*)\}/.exec(source)?.[1] ?? "";
const EM = Object.fromEntries([...table.matchAll(/"?(\w+)"?: ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
const CAP = Number(/const CAP = ([\d.]+)/.exec(source)?.[1]);
assert(EM.MIDNIGHT > 0 && CAP > 0, "read the reserved sizes from labels.ts");

const NAMES = ["NOON", "MIDNIGHT", "SUN", "MOON"];
// New moon, first quarter and full moon, at four hours each.
const TIMES = ["2027-01-08", "2027-01-15", "2027-01-22"].flatMap((d) => ["05:10", "11:00", "17:20", "23:00"].map((t) => `${d}T${t}:00Z`));

async function drive(engine, webFont) {
  const browser = await engine.launch();
  try {
    await Promise.all([[320, 568], [390, 844], [820, 1180]].map(async ([width, height]) => {
      const page = await browser.newPage({ serviceWorkers: "block", viewport: { width, height }, deviceScaleFactor: 2, timezoneId: "America/New_York" });
      if (!webFont) await page.route(/\.woff2$/, (r) => r.abort());
      // The page and its lettering are asked of this site and no other (DEC-095).
      const away = new Set();
      page.on("request", (r) => { const to = new URL(r.url()); if (/^http/.test(to.protocol) && to.origin !== url.origin) away.add(to.origin); });
      await page.addInitScript(() => {
        localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 40, lon: -74 }));
        window.words = [];
        // Each paint starts by wiping the dial, so the list is always the last one's.
        const wipe = CanvasRenderingContext2D.prototype.clearRect;
        CanvasRenderingContext2D.prototype.clearRect = function (...args) {
          if (this.canvas.id === "sky") window.words = [];
          return wipe.apply(this, args);
        };
        const write = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
          if (this.canvas.id === "sky") {
            const m = this.measureText(text);
            window.words.push({ text, px: parseFloat(/([\d.]+)px/.exec(this.font)[1]), left: x - m.actualBoundingBoxLeft, right: x + m.actualBoundingBoxRight,
              top: y - m.actualBoundingBoxAscent, bottom: y + m.actualBoundingBoxDescent, x, y });
          }
          return write.call(this, text, x, y, ...rest);
        };
      });
      // One load, then only the clock moves: the font comes from the network, so
      // ask for it once, and again only if the network dropped it.
      const cinzel = () => [...document.fonts].some((f) => /Cinzel/.test(f.family) && f.weight === "500 700" && f.status === "loaded");
      let loaded = false;
      for (let tries = 0; tries < (webFont ? 4 : 1) && !loaded; tries++) {
        await page.clock.setFixedTime(new Date(TIMES[0]));
        await page.goto(url.href); await onClock(page);
        if (webFont) await page.waitForFunction(cinzel, null, { timeout: 8000 }).catch(() => {});
        loaded = await page.evaluate(cinzel);
      }
      assert.equal(loaded, webFont, `${width}: ${webFont ? "the web font did not load" : "the web font was not blocked"}`);
      assert.deepEqual([...away], [], `${width}: the page asked another site for something`);
      const seen = new Set();
      for (const time of TIMES) {
        await page.clock.setFixedTime(new Date(time));
        await page.evaluate(() => { window.words = []; dispatchEvent(new Event("resize")); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
        // Every writing, not every word: there are two sixes.
        const words = await page.evaluate(() => window.words);
        const find = (name) => words.find((w) => w.text === name);
        seen.add(JSON.stringify([find("SUN")?.x, find("MOON")?.x]));
        const at = `${engine.name()} ${width}px ${webFont ? "Cinzel" : "fallback"} ${time}`;
        // By the new moon SUN may have no clear place; at the quarter and the full it must.
        for (const name of NAMES) assert(find(name) || (name === "SUN" && time.startsWith("2027-01-08")), `${at}: ${name} was not written`);
        assert.equal(words.filter((w) => w.text === "6").length, 2, `${at}: both sixes are measured`);
        for (const w of words) {
          const { text } = w;
          assert(EM[text], `${at}: "${text}" is not a word the dial may carry (DEC-075)`);
          // One CSS px of grace: the boxes keep 2.5 clear between them.
          const half = (EM[text] * w.px) / 2 + 2, tall = CAP * w.px + 2;
          assert(w.x - w.left <= half && w.right - w.x <= half, `${at}: ${text} is wider than its box: ${(w.right - w.left).toFixed(1)} over ${(EM[text] * w.px).toFixed(1)}`);
          assert(w.y - w.top <= tall && w.bottom - w.y <= 2, `${at}: ${text} is taller than its box`);
        }
        words.forEach((p, i) => words.slice(i + 1).forEach((q) =>
          assert(p.right <= q.left || q.right <= p.left || p.bottom <= q.top || q.bottom <= p.top, `${at}: ${p.text} meets ${q.text}`)));
      }
      assert.equal(seen.size, TIMES.length, `${width}: the dial did not follow the clock`);
      await page.close();
    }));
    console.log(`dial-words: ${engine.name()} ${webFont ? "web font" : "fallback font"} OK`);
  } finally { await browser.close(); }
}
await Promise.all([chromium, webkit].flatMap((e) => [drive(e, true), drive(e, false)]));
console.log("dial-words: OK");
