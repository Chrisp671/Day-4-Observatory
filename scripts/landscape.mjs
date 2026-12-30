// DEC-070. Keep the controls and sky together in landscape. DEC-097: and the time buttons clear of the bottom bar.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { onClock } from "./instrument.mjs";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
for (const engine of [chromium, webkit].filter(e => (process.env.ENGINE ?? e.name()) === e.name())) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[390, 844], [820, 1180], [844, 390], [721, 960], [768, 1024], [960, 640], [1023, 768], [1024, 768], [1180, 820], [1366, 768]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, timezoneId: "UTC" });
      page.setDefaultTimeout(5000);
      await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
      await page.goto(url.href, { waitUntil: "networkidle" }); await onClock(page);
      const el = selector => page.locator(selector);
      await page.evaluate(() => document.fonts.ready);
      const sky = await el("#sky").boundingBox();
      const rail = await el(".rail").boundingBox();
      if (engine === chromium) await page.screenshot({ path: "web/.shots/layout-" + width + ".png" });
      // One stepper with a unit picker (DEC-073): its two arrows and the picker are full thumb targets.
      assert(await el("#steppers button, #step-unit").evaluateAll(parts => parts.length === 3 &&
        parts.every(part => { const r = part.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })),
        "both arrows and the unit picker need 44px");
      assert(sky.width >= 320, width + "px layout collapsed the dial to " + sky.width + "px");
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width >= 1024) {
        assert(sky.x + sky.width <= rail.x, "dial must sit beside time controls");
        assert(rail.y + rail.height <= (await el("#bar").boundingBox()).y, "rail should be visible on arrival");
        await el("#observing-toggle").click();
        await el("#gauge-toggle").click();
        await el("#gauges").evaluate(e => e.scrollIntoView({ block: "end" }));
        const after = await el("#sky").boundingBox();
        assert(after.y >= 0 && after.y + after.height <= height, "dial scrolled out of view");
        // Scroll past the header, where a non-sticky stage would disappear.
        await el("#tonight-toggle").click();
        await page.evaluate(() => scrollTo(0, 600));
        await page.waitForFunction(() => scrollY >= 500);
        const pinned = await el("#stage").boundingBox();
        assert(Math.abs(pinned.y) <= 1, width + ": open folds lost the sticky dial at " + pinned.y);
        await el("#tonight-toggle").click();
      } else {
        assert(sky.y + sky.height <= rail.y, "portrait controls overlap dial");
      }
      const before = await el("#when").textContent();
      await page.locator("#step-unit").selectOption("month");
      await page.getByRole("button", { name: "Forward one month", exact: true }).tap();
      assert.notEqual(await el("#when").textContent(), before);
      console.log(engine.name(), width, "layout passed");
      await page.close();
    }
    // DEC-097. Held upright and on its side, and on two large screens, with and without the browser's own bars: the time buttons stand whole above the bottom
    // bar, the dial keeps its size, and what moved into the dial's corners stays off the dial. The smallest scrolls while it asks for the city.
    const tablets = [[744, 1133], [744, 1059], [768, 1024], [768, 950], [810, 1080], [810, 1006], [820, 1180], [820, 1106], [834, 1194], [1024, 1366],
      [1024, 768], [1024, 694], [1080, 736], [1133, 744], [1133, 670], [1180, 746], [1366, 768], [1920, 1080], [2560, 1300]]
      .flatMap(size => size[1] === 950 ? [[...size, true]] : [[...size, true], [...size, false]]);
    await Promise.all([0, 1, 2, 3].map(async () => {
      for (let next; (next = tablets.shift()) !== undefined;) {
        const [width, height, known] = next, name = `${engine.name()} ${width}x${height}, ${known ? "place known" : "first visit"}`;
        const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, timezoneId: "America/Chicago" });
        page.setDefaultTimeout(10000);
        await page.clock.setFixedTime(new Date("2026-12-23T03:30:00Z"));
        if (known) await page.addInitScript(() => localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 32.65, lon: -97.38, tz: "America/Chicago", city: "Fort Worth, Texas, US" })));
        await page.goto(url.href, { waitUntil: "networkidle" }); await onClock(page);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForFunction(() => document.querySelector("#sky").offsetHeight <= document.querySelector("#stage").clientHeight); // drawn at its size
        const at = await page.evaluate(async () => {
          document.querySelector("#tonight-sign").textContent = "Venus, the morning star"; // the longest there is
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          const box = s => document.querySelector(s).getBoundingClientRect(), sky = box("#sky");
          const under = sky.top - box(".invite").bottom;
          const off = (x, y) => Math.hypot(x - sky.left - sky.width / 2, y - sky.top - sky.height / 2) - sky.height / 2;
          const door = box("#darkened-open"), sign = box("#tonight-sign");
          return { under, room: box("#bar").top - box(".rail").bottom, dial: sky.width, door: off(door.left, door.top), sign: off(sign.right, sign.top) };
        });
        assert(at.room >= 0, `${name}: the bottom bar covers ${-at.room}px of the time buttons`);
        assert(at.dial >= 320, `${name}: the dial shrank to ${at.dial}px`);
        assert(width > height || (at.door >= 4 && at.sign >= 4), `${name}: a corner stands on the dial: ${JSON.stringify(at)}`);
        assert(width < height || at.under <= 24, `${name}: ${at.under}px of nothing between Find something and the dial`);
        await page.locator("#darkened-open").tap();
        await page.locator("dialog[open]").waitFor();
        console.log(name, "time buttons clear of the bar");
        await page.close();
      }
    }));
  } finally { await browser.close(); }
}
