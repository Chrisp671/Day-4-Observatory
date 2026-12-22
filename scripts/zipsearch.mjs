// US ZIP codes in the city search (DEC-077), typed as a person types them.
// usage: node scripts/zipsearch.mjs [http://127.0.0.1:4173/]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(["localhost", "127.0.0.1"].includes(url.hostname), "drive a local preview only");

await Promise.all([chromium, webkit].flatMap((engine) => [[320, 568], [390, 844], [820, 1180]].map(async ([width, height]) => {
  const browser = await engine.launch();
  try {
    const at = `${engine.name()} ${width}`;
    const open = async () => {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: width < 500, timezoneId: "America/New_York" });
      page.asked = [];
      page.on("request", (r) => page.asked.push(r.url()));
      await page.addInitScript(() => { if (!localStorage.length) localStorage.setItem("day4-observatory.station", JSON.stringify({ lat: 40, lon: -74 })); });
      return page;
    };
    const ready = async (page) => {
      await page.goto(url.href, { waitUntil: "networkidle" });
      await page.locator("#station").tap();
      await page.locator("#city-in").tap();
    };
    const says = (page, words) => page.waitForFunction((w) => document.querySelector("#station-status").textContent.includes(w), words, { timeout: 8000 })
      .catch(async () => assert.fail(`${at}: wanted "${words}", got "${await page.locator("#station-status").textContent()}"`));

    const page = await open();
    await ready(page);
    assert(!page.asked.some((u) => u.includes("zips.json")), `${at}: the ZIP list waits until it is wanted`);
    await page.keyboard.type("761");
    await says(page, "Keep typing");
    await page.keyboard.type("33");
    const hit = page.locator(".city-opt");
    await hit.waitFor({ timeout: 8000 });
    assert.equal(await hit.count(), 1, at);
    assert.match(await hit.innerText(), /Fort Worth\s+Texas 76133/i, at);
    const box = await hit.boundingBox();
    assert(box.height >= 44 && box.x >= 0 && box.x + box.width <= width, `${at}: the result is a full-size target on the screen`);
    assert(await hit.evaluate((e) => [...e.children].every((c) => c.scrollWidth <= c.clientWidth + 1 || getComputedStyle(c).display === "inline")), `${at}: the result is not cut off`);
    await hit.tap();
    await page.waitForFunction(() => document.querySelector("#station").textContent.includes("Fort Worth"));
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("day4-observatory.station")));
    assert.deepEqual(kept, { lat: 32.65, lon: -97.38, tz: "America/Chicago", city: "Fort Worth, Texas, US" }, at);
    assert.equal(page.asked.filter((u) => u.includes("zips.json")).length, 1, `${at}: fetched once`);
    assert(!page.asked.some((u) => u.includes("76133")), `${at}: the ZIP itself is never sent`);

    await page.locator("#station").tap();
    await page.locator("#city-in").tap();
    await page.keyboard.type("00000");
    await says(page, "No US ZIP code 00000");
    await page.locator("#city-in").fill("dallas");
    await page.locator(".city-opt", { hasText: "Dallas" }).first().waitFor();
    await page.close();

    const lost = await open();
    await lost.route("**/zips.json", (r) => r.abort());
    await ready(lost);
    await lost.keyboard.type("76133");
    await says(lost, "could not be loaded");
    await lost.unroute("**/zips.json");
    await lost.keyboard.press("Backspace");
    await lost.keyboard.type("3");
    await lost.locator(".city-opt", { hasText: "Fort Worth" }).waitFor({ timeout: 8000 });
    console.log(`zipsearch: ${at} OK`);
  } finally { await browser.close(); }
})));
console.log("zipsearch: OK");
