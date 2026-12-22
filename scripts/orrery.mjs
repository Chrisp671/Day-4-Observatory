// DEC-069. Check calendar stepping and the rendered diagram.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { onClock } from "./instrument.mjs";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    // Exercise a real sentinel separately from the deterministic event-order tests.
    if (engine === chromium) {
      for (const [width, height] of [[390, 844], [820, 1180]]) {
        const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
        page.setDefaultTimeout(5000);
        const session = await page.context().newCDPSession(page);
        const { targetInfo } = await session.send("Target.getTargetInfo");
        await session.send("Browser.setPermission", {
          permission: { name: "screen-wake-lock" }, setting: "granted",
          origin: url.origin, browserContextId: targetInfo.browserContextId,
        });
        await page.goto(url.href); await onClock(page);
        await page.locator("#observing-toggle").click();
        const label = page.locator("#awake-label");
        await label.tap();
        await page.getByText("Screen will stay awake", { exact: true }).waitFor();
        await label.evaluate(el => el.scrollIntoView({ block: "center" }));
        await page.screenshot({ path: "web/.shots/awake-" + width + ".png" });
        await label.tap();
        assert(!await page.locator("#awake").isChecked());
        assert.equal(await page.locator("#awake-status").textContent(), "");
        await page.close();
      }
    }
    for (const [width, height] of [[844, 390], [320, 568], [390, 844], [820, 1180], [640, 320], [568, 320]]) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, timezoneId: "UTC" });
      page.setDefaultTimeout(5000);
      await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
      await page.addInitScript(width => {
        window.requests = window.releases = 0;
        Object.defineProperty(navigator, "wakeLock", { value: width === 320 ? undefined : {
          async request(kind) {
            window.requests++;
            if (kind !== "screen" || window.requests > 2) throw new Error("denied");
            return window.grant = Object.assign(new EventTarget(), { released: false, async release() { window.releases++; } });
          },
        } });
        const arc = CanvasRenderingContext2D.prototype.arc;
        CanvasRenderingContext2D.prototype.arc = function (x, y, radius, ...args) {
          if (this.canvas.id === "orbit-chart" && radius === 6) this.canvas.dataset.moon = [x, y].join(",");
          return arc.call(this, x, y, radius, ...args);
        };
        const stroke = CanvasRenderingContext2D.prototype.stroke;
        CanvasRenderingContext2D.prototype.stroke = function (...args) {
          if (this.canvas.id === "orbit-chart") this.canvas.dataset.ring = this.strokeStyle;
          return stroke.apply(this, args);
        };
        const write = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (...args) {
          if (this.canvas.id === "orbit-chart") {
            const px = Number(this.font.match(/([0-9.]+)px/)[1]);
            this.canvas.dataset.numberPx = String(px * this.getTransform().a);
          }
          return write.apply(this, args);
        };
      }, width);
      await page.goto(url.href, { waitUntil: "networkidle" }); await onClock(page);
      const el = selector => page.locator(selector);
      await el("#observing-toggle").click();
      const keep = el("#awake");
      assert.equal(await keep.count(), 1, "Keep screen awake missing");
      assert.equal(await page.evaluate(() => window.requests), 0);
      if (width === 320) {
        assert(await keep.isDisabled());
        assert.match(await el("#awake-status").innerText(), /Unavailable/);
      } else {
        await keep.tap();
        assert.match(await el("#awake-status").innerText(), /stay awake/);
        // The browser can release after changing document.hidden but before notifying the shell.
        await page.evaluate(() => {
          Object.defineProperty(document, "hidden", { configurable: true, value: true });
          window.grant.released = true;
          window.grant.dispatchEvent(new Event("release"));
          document.dispatchEvent(new Event("visibilitychange"));
        });
        assert(await keep.isChecked(), "background release cleared opt-in");
        assert.equal(await el("#awake-status").innerText(), "Paused");
        const resume = () => page.evaluate(() => {
          delete document.hidden;
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await resume();
        assert.equal(await page.evaluate(() => window.requests), 2);
        assert.match(await el("#awake-status").innerText(), /stay awake/);
        await keep.tap();
        assert.equal(await page.evaluate(() => window.releases), 1);
        await resume();
        assert.equal(await page.evaluate(() => window.requests), 2, "manual opt-out must stick");
        await keep.tap();
        assert(!await keep.isChecked());
        assert.match(await el("#awake-status").innerText(), /unavailable/);
      }
      await el("#orbit-open").press("Enter");
      const dialog = el("#orbit-dialog");
      await dialog.waitFor();
      assert.match(await dialog.locator(".guide").first().innerText(), /rings are evenly spaced.*planets are enlarged/i,
        "explain the diagram scale separately from the measured distances");
      assert.equal(await el("#orbit-list li").count(), 8);
      assert.match(await el("#orbit-list").textContent(), /Earth · 270.1° · 1.02 AU/);
      assert.equal(await el("#orbit-chart").evaluate(c => getComputedStyle(c).touchAction), "manipulation");
      assert(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth));
      const pixels = () => el("#orbit-chart").evaluate(c => c.toDataURL());
      await page.evaluate(() => document.fonts.ready);
      const chart = await el("#orbit-chart").boundingBox();
      const forward = await el("#orbit-forward").boundingBox();
      const bounds = await dialog.boundingBox();
      assert(chart.y >= bounds.y && Math.max(chart.y + chart.height, forward.y + forward.height)
        <= bounds.y + bounds.height, width + ": show the entire diagram and month controls together");
      const font = await el("#orbit-chart").evaluate(c => Number(c.dataset.numberPx) * c.clientWidth / c.width);
      assert(font >= 12, width + ": orbital digits too small at " + font + "px");
      if (engine === chromium) await dialog.screenshot({ path: "web/.shots/orbits-" + width + ".png" });
      const contrast = await dialog.evaluate(d => {
        const ring = d.querySelector("canvas").dataset.ring;
        const luminance = rgb => rgb.map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
          .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
        return (luminance(ring.slice(1).match(/../g).map(hex => parseInt(hex, 16))) + 0.05)
          / (luminance(getComputedStyle(d).backgroundColor.match(/\d+/g).map(Number)) + 0.05);
      });
      assert(contrast >= 3, "daylight ring contrast " + contrast);
      const marker = () => el("#orbit-chart").getAttribute("data-moon");
      const initial = await marker();
      assert(initial, "Moon marker missing");
      assert.match(await el("#orbit-list").textContent(), /Moon around Earth.*km/);
      const start = await pixels();
      const time = await el("#orbit-when").textContent();
      await el("#orbit-forward").tap();
      assert.match(await el("#orbit-when").innerText(), /Jul 21/);
      const status = el("#orbit-dialog [role=status]");
      assert.equal(await status.count(), 1, "missing month announcement");
      assert.equal(await status.textContent(), await el("#orbit-when").textContent());
      assert.notEqual(await marker(), initial, "Moon did not move");
      assert(start !== await pixels(), "calendar step left the diagram unchanged");
      await el("#orbit-back").press("Enter");
      assert.equal(await el("#orbit-when").textContent(), time);
      assert.equal(await status.textContent(), time);
      assert.equal(await marker(), initial);
      assert(start === await pixels(), "round trip changed the diagram");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => document.activeElement.id), "orbit-open");
      console.log(engine.name(), width, "orrery passed");
      await page.close();
    }
  } finally { await browser.close(); }
}
