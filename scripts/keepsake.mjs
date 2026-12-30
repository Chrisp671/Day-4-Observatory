// DEC-073. Drive the keepsake: errors in words, the daylight case, a long
// title, the saved PNG, sharing, printing, focus and layout from 320 to 1180.
//   node scripts/keepsake.mjs <url> [opener selector] [folder for pictures]
// A worker that keeps a copy on the device would answer before the network this pretends to be, so none is let in.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { onClock } from "./instrument.mjs";
const { chromium, webkit } = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
const opener = process.argv[3] ?? "#keepsake-open";
const shots = process.argv[4] ?? "web/.shots";
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
mkdirSync(shots, { recursive: true });

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  const name = engine.name();
  try {
    // A place typed before the city list is in is answered when it arrives, and
    // one whose list never comes is told so.
    for (const arrives of [true, false]) {
      const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
      let settle;
      await page.route("**/cities.json", (r) => new Promise((go) => { settle = () => (arrives ? r.continue() : r.abort()).then(go); }));
      await page.goto(url.href); await onClock(page);
      await page.locator("#observing-toggle").click();
      await page.locator(opener).click();
      await page.locator("#ks-place").fill("Fort Worth");
      assert.match(await page.locator("#ks-place-help").innerText(), /Looking up/);
      await settle();
      if (arrives) await page.locator(".ks-hits button", { hasText: "Fort Worth, Texas, US" }).waitFor({ timeout: 8000 });
      else await page.waitForFunction(() => /could not be loaded/.test(document.querySelector("#ks-place-help").textContent), null, { timeout: 8000 });
      await page.close();
    }
    for (const [width, height] of [[390, 844], [320, 568], [820, 1180], [1180, 820]]) {
      const page = await browser.newPage({ serviceWorkers: "block", viewport: { width, height }, acceptDownloads: true, timezoneId: "UTC" });
      page.setDefaultTimeout(15000);
      const faults = [];
      page.on("pageerror", (e) => faults.push(String(e)));
      // Watch, from outside, the promise that nothing typed is kept or sent.
      const asked = [];
      page.on("request", (r) => asked.push(r.method() + " " + r.url() + " " + (r.postData() ?? "")));
      await page.addInitScript(() => {
        window.printed = 0;
        window.print = () => { window.printed++; };
        window.shared = [];
        window.refuse = "";
        Object.defineProperty(navigator, "canShare", { configurable: true, value: (d) => d.files?.[0]?.type === "image/png" });
        Object.defineProperty(navigator, "share", { configurable: true, value: async (d) => {
          window.shared.push([Object.keys(d).join(), d.files[0].name, d.files[0].size]);
          if (window.refuse) throw new DOMException("no", window.refuse);
        } });
      });
      await page.goto(url.href, { waitUntil: "networkidle" }); await onClock(page);
      const el = (selector) => page.locator("#keepsake " + selector);
      const stored = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]));
      await page.evaluate((s) => document.querySelector(s).click(), opener);
      await page.locator("#keepsake").waitFor();
      const before = await stored();
      const said = el("form .ks-said");
      const make = el(".ks-main");

      // Nothing filled in, then a date that never was.
      await make.click();
      assert.match(await el("#ks-when-error").innerText(), /choose the month/);
      assert.equal(await page.evaluate(() => document.activeElement.id), "ks-month");
      await el("#ks-month").selectOption("2");
      await el("#ks-day").fill("30");
      await el("#ks-year").fill("1998");
      await make.click();
      assert.match(await el("#ks-when-error").innerText(), /February 1998 has 28 days/);
      assert.equal(await page.evaluate(() => document.activeElement.id), "ks-day");
      assert.equal(await el("#ks-day").getAttribute("aria-invalid"), "true");
      assert(await el(".ks-result").isHidden());
      if (width === 390) await page.screenshot({ path: join(shots, `keepsake-${name}-error.png`) });

      // A place typed and not chosen is no place.
      await el("#ks-day").fill("14");
      await el("#ks-place").fill("zzzzqq");
      assert.match(await el("#ks-place-help").innerText(), /No city found/);
      await make.click();
      assert.match(await el("#ks-place-error").innerText(), /choose a place/);
      // A ZIP code typed before the list is in is answered when it arrives (DEC-077).
      if (width === 390) {
        let arrive;
        await page.route("**/zips.txt", (r) => new Promise((go) => { arrive = () => r.continue().then(go); }));
        await el("#ks-place").fill("761");
        assert.match(await el("#ks-place-help").innerText(), /Keep typing/);
        await el("#ks-place").fill("76133");
        assert.match(await el("#ks-place-help").innerText(), /Looking up/);
        // It may arrive while the dialog is closed: opening it again must ask again.
        const shut = name === "webkit";
        if (shut) await el(".ks-close").click();
        await arrive();
        if (shut) {
          await page.waitForLoadState("networkidle");
          await page.waitForTimeout(500);
          await page.locator("#keepsake-open").evaluate((b) => b.click());
          assert.equal(await el("#ks-place").inputValue(), "76133", "the words are kept");
        }
        await page.locator(".ks-hits button", { hasText: "Fort Worth, Texas, US 76133" }).waitFor({ timeout: 8000 });
        await el("#ks-place").fill("00000");
        assert.match(await el("#ks-place-help").innerText(), /No US ZIP code 00000/);
      }
      await el("#ks-place").fill("Fort Wor");
      await el(".ks-hits button").first().click();
      assert.equal(await el("#ks-place").inputValue(), "Fort Worth, Texas, US");
      assert(await el(".ks-hits").isHidden());

      // A June evening.
      await el("#ks-month").selectOption("6");
      await el("#ks-day").fill("20");
      await el("#ks-time").fill("22:30");
      await el("#ks-name").fill("Our wedding");
      const ready = async () => {
        const old = await el(".ks-picture img").getAttribute("src");
        await make.click();
        await page.waitForFunction((was) => {
          const src = document.querySelector("#keepsake .ks-picture img").getAttribute("src");
          return src !== null && src !== was;
        }, old);
        await page.waitForFunction(() => document.activeElement?.tagName === "H3");
      };
      const save = async (as) => {
        const [file] = await Promise.all([page.waitForEvent("download"), el(".ks-actions button").first().click()]);
        const path = join(shots, `keepsake-${name}-${as}.png`);
        await file.saveAs(path);
        const png = readFileSync(path);
        assert.equal(png.subarray(1, 4).toString(), "PNG");
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [2400, 3000]);
        return file.suggestedFilename();
      };
      await ready();
      const alt = () => el(".ks-picture img").getAttribute("alt");
      assert.match(await alt(), /“Our wedding”.*Fort Worth, Texas, US on Saturday, June 20, 1998 at 10:30 pm.*east is at the left.*ESV$/);
      assert.equal(await said.innerText(), "Your picture is ready.");
      const top = await el("h3").evaluate((h) => h.getBoundingClientRect().top);
      assert(top >= 0 && top < height, `${width}: the picture's heading is off screen at ${top}`);
      await page.screenshot({ path: join(shots, `keepsake-${name}-${width}.png`) });

      // Layout: nothing off the side, every target 48px, every letter 16px.
      const layout = await page.locator("#keepsake").evaluate((d) => ({
        wide: d.scrollWidth - d.clientWidth,
        small: [...d.querySelectorAll("button,input,select")].filter((e) => {
          const b = (e.type === "checkbox" ? e.closest("label") : e).getBoundingClientRect();
          return b.width > 0 && (b.height < 48 || b.width < 44);
        }).map((e) => e.id || e.textContent),
        type: Math.min(...[...d.querySelectorAll("*:not([type=checkbox])")].map((e) => parseFloat(getComputedStyle(e).fontSize))),
        unnamed: [...d.querySelectorAll("input,select")].filter((e) => e.labels.length === 0).length,
      }));
      assert.deepEqual([layout.wide <= 0, layout.small, layout.type >= 16, layout.unnamed], [true, [], true, 0], JSON.stringify(layout));

      const share = el(".ks-actions button").nth(1);
      await share.click();
      const sent = await page.evaluate(() => window.shared[0]);
      assert.deepEqual(sent.slice(0, 2), ["files", "day4-sky-1998-06-20.png"]);
      assert(sent[2] > 50000);
      const did = el(".ks-result .ks-said");
      await page.evaluate(() => { window.refuse = "AbortError"; });
      await share.click();
      assert.equal(await did.textContent(), "");
      await page.evaluate(() => { window.refuse = "NotAllowedError"; });
      await share.click();
      await page.waitForFunction(() => /did not work/.test(document.querySelector("#keepsake .ks-result .ks-said").textContent));

      if (width === 390) {
        assert.equal(await save("night"), "day4-sky-1998-06-20.png");
        // The longest title there can be, in the widest letters, by day.
        await el("#ks-name").fill("W".repeat(80));
        await el("#ks-time").fill("12:00");
        await el("#ks-verse").selectOption({ label: "Jeremiah 31:35" });
        await ready();
        assert.match(await alt(), /“W{60}”.*sun was up. These stars were there, behind the daylight/);
        await save("long");
        await el("#ks-name").fill("");
        await el("#ks-unknown").check();
        assert(await el("#ks-time").isDisabled());
        await el("#ks-month").selectOption("12");
        await el("#ks-verse").selectOption({ label: "Psalm 19:1" });
        await ready();
        assert.match(await alt(), /time is not known, so this is the sky at 9:00 pm/);
        await save("unknown");
        // The other half of the world, where Orion stands on his head.
        await el("#ks-place").fill("Sydney");
        await el("#ks-place").press("Enter");
        await el("#ks-name").fill("The night our first grandchild came home");
        await ready();
        await save("south");
      }

      // Print: the picture, all of it, and nothing else.
      await el(".ks-actions button").nth(2).click();
      assert.equal(await page.evaluate(() => window.printed), 1);
      await page.emulateMedia({ media: "print" });
      const onPaper = await page.evaluate(() => [...document.querySelectorAll("body *")]
        .filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0 && e.children.length === 0)
        .map((e) => e.tagName));
      assert.deepEqual(onPaper, ["IMG"]);
      if (engine === chromium && width === 390) {
        for (const format of ["Letter", "A4"]) {
          const pdf = await page.pdf({ format, printBackground: true, path: join(shots, `keepsake-${format}.pdf`) });
          assert.equal(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g).length, 1, format + ": one sheet");
        }
      }
      await page.emulateMedia({ media: null });

      assert.equal(await stored(), before, "the keepsake kept something");
      for (const r of asked) {
        assert(r.startsWith("GET ") && !/wedding|Worth|1998|W{9}/i.test(decodeURIComponent(r)), "left the device: " + r);
      }
      await page.keyboard.press("Escape");
      await page.locator("#keepsake").waitFor({ state: "hidden" });
      assert.deepEqual(faults, []);
      console.log(name, width, "keepsake passed");
      await page.close();
    }
  } finally { await browser.close(); }
}
