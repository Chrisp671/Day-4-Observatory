// DEC-068. The dial and keyboard entry must open the same map.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { onClock, showTabs } from "./instrument.mjs";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
const hash = createHash("sha256").update(readFileSync("web/public/earth-june.png")).digest("hex");
assert(readFileSync("web/public/ATTRIBUTION.md", "utf8").includes(hash));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[320, 720], [390, 844], [820, 1180], [844, 390]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, timezoneId: "UTC" });
      page.setDefaultTimeout(5000);
      await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
      // A chosen station: with none the first sky is a guess (DEC-073), which firstsky.mjs drives.
      await page.addInitScript(() => {
        if (localStorage.getItem("day4-observatory.station") === null)
          localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 40, lon: -74 }));
      });
      await page.goto(url.href, { waitUntil: "networkidle" }); await onClock(page);
      const el = selector => page.locator(selector);
      const station = await el("#station").innerText();
      await el("#sky").tap();
      await el("#earth-dialog").waitFor();
      await el("#earth-dialog img").evaluate(img => img.decode());
      await page.evaluate(() => document.fonts.ready);
      if (engine === chromium && width === 390)
        await page.screenshot({ path: "web/.shots/earth-phone.png" });
      const initial = await el("#earth-reading").textContent();
      assert.match(initial, /40.0°N 74.0°W/, "opening touch changed the inspection point");
      await el("#earth-map").evaluate(map => map.scrollIntoView({ block: "center", behavior: "instant" }));
      const map = el("#earth-map");
      assert.equal(await map.evaluate(e => getComputedStyle(e).touchAction), "manipulation",
        "the map must let a vertical swipe scroll the dialog");
      const box = await map.boundingBox();
      for (const [fraction, side] of [[2 / 3, /°E .*above/], [1 / 6, /°W .*below/]]) {
        await page.touchscreen.tap(box.x + box.width * fraction, box.y + box.height / 2);
        assert.match(await el("#earth-reading").innerText(), side, "east and west must match the map");
      }
      await map.tap();
      // Pixel rounding can move a tap one degree on the narrow map.
      assert(Math.abs(Number(await el("#earth-lat").inputValue())) <= 1, "tap missed equator");
      assert(Math.abs(Number(await el("#earth-lon").inputValue())) <= 1, "tap missed Greenwich");
      await el("#earth-lat").press("End");
      assert.match(await el("#earth-reading").innerText(), /90.0°N .*23.4° above/);
      await el("#earth-lat").press("Home");
      await el("#earth-lon").press("End");
      assert.match(await el("#earth-reading").innerText(), /180.0°E .*23.4° below/);
      await el("#earth-home").click();
      assert.equal(await el("#earth-reading").textContent(), initial);
      assert(await el("#earth-dialog").evaluate(e => e.scrollWidth <= e.clientWidth));
      await el("#earth-close").click();
      assert.equal(await el("#station").innerText(), station);
      await el("#observing-toggle").click();
      await el("#earth-open").press("Enter");
      await el("#earth-dialog").waitFor();
      await page.keyboard.press("Escape");
      await el("#earth-dialog").waitFor({ state: "hidden" });
      await el("#station").click();
      await el("#city-in").fill("dfw");
      await el("#city-opt-0").click();
      assert.equal(await el("#station").innerText(), "Dallas");
      const saved = () => page.evaluate(() => localStorage.getItem("day4-observatory.station"));
      const before = await saved();
      assert.equal(JSON.parse(before).tz, "America/Chicago");
      await page.locator("#step-unit").selectOption("day");
      const stepDay = () => page.getByRole("button", { name: "Forward one day", exact: true }).click();
      await stepDay();
      for (const choice of ["live", "held", "keep"]) {
        if (choice === "held") await el("#freeze").click();
        const prior = await el("#when").innerText();
        await el("#earth-open").click();
        await el("#earth-lat").press("Home");
        const measure = async id => {
          const box = await el(id).boundingBox();
          assert(box && box.width >= 44 && box.height >= 44, id);
        };
        await measure("#earth-preview");
        await el("#earth-preview").click();
        await measure("#preview-keep");
        await measure("#preview-revert");
        if (choice === "live" && engine === chromium) {
          await page.screenshot({ path: "web/.shots/station-preview-" + width + ".png" });
        }
        assert.equal(await saved(), before);
        assert.notEqual(await el("#station").innerText(), "Dallas");
        if (choice === "held") await el("#now").click();
        else await stepDay();
        await el(choice === "keep" ? "#preview-keep" : "#preview-revert").click();
        assert(await el("#station").evaluate(e => e === document.activeElement));
        assert.equal(await el("#preview-notice").textContent(),
          choice === "keep" ? "Using the previewed location." : "Location and clock restored.");
        if (choice !== "keep") {
          assert.equal(await el("#when").innerText(), prior, "Revert lost the travelled clock");
          assert.equal(await el("#freeze").getAttribute("aria-pressed"), String(choice === "held"));
          assert.equal(await el("#station").innerText(), "Dallas");
          assert.equal(await saved(), before);
        } else {
          assert.equal(JSON.parse(await saved()).lat, -90);
        }
      }
      await el("#tab-planets").click();
      await el("#sky").tap();
      assert(await el("#earth-dialog").isHidden(), "Earth must open only in Stargazer");
      const kept = await saved();
      await page.goto(url.href + "?shared#sky=1&at=1782043200&mode=day4&top=12", { waitUntil: "networkidle" }); await showTabs(page);
      await el("#shared-banner").waitFor();
      await el("#sky").tap();
      await el("#earth-lat").press("End");
      await el("#earth-preview").click();
      assert.equal(await el("#preview-keep").innerText(), "Keep for this visit");
      // The decorative sky extends to the viewport edges. Measure the controls themselves.
      assert(await el("#preview-banner").evaluate(e => {
        const box = e.getBoundingClientRect();
        return [...e.children].every(child => {
          const r = child.getBoundingClientRect();
          return r.left >= box.left && r.right <= box.right && child.scrollWidth <= child.clientWidth;
        });
      }), "preview controls must fit the banner");
      await el("#tab-planets").click();
      await el("#preview-keep").click();
      assert(await el("#tab-planets").evaluate(e => e === document.activeElement),
        "Keep must return focus to the active tab outside Stargazer");
      assert.equal(await saved(), kept);
      console.log(engine.name(), width, "Earth passed");
      await page.close();
    }
  } finally { await browser.close(); }
}
