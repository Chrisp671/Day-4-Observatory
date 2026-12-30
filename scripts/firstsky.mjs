// DEC-073. The first sky and the darkened hours, in both engines:
//   - a first visit in America/Chicago shows Chicago, says it is a guess, and
//     saves nothing; reloading asks again;
//   - "Yes" makes that city the choice, saved, and the question goes; an answer
//     to "Use my location" that comes later does not take the choice back;
//   - a clock that names no place (UTC) is not asked about: the page says it
//     does not know, offers the two ways to choose, and reads out no numbers;
//   - a guess that names no town is made again when the city list is in, also
//     after the station editor is left or a previewed place is undone;
//   - refusing the location prompt is said beside the question, keeps the sky
//     and leads on to the city search, which works from any view;
//   - a location that is given, or a city that is picked, is a choice: the
//     question goes and the choice is there after a reload;
//   - a stored station wins over the device's time zone, and is never asked about;
//   - the darkened hours are explained at noon and at midnight, by the words
//     under the dial and by a tap on the dark arc itself, and focus comes back.
// usage: node scripts/firstsky.mjs [http://127.0.0.1:4173/] [folder for pictures]
// A worker that keeps a copy on the device would answer before the network this pretends to be, so none is let in.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { onClock } from "./instrument.mjs";
const playwright = createRequire(new URL("./review/package.json", import.meta.url))("playwright");
const url = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname), "local preview only");
const out = process.argv[3] ?? "web/.shots/firstsky";
await mkdir(out, { recursive: true });

const KEY = "day4-observatory.station";
/** 7:30 pm in Chicago on the winter solstice. */
const NIGHT = "2026-12-22T01:30:00Z";
const NOON = "2026-12-21T18:00:00Z";
const SIZES = [[320, 568], [390, 844], [820, 1180]];

for (const engine of ["chromium", "webkit"]) {
  const browser = await playwright[engine].launch();
  try {
    /** `place` is what the browser's location prompt comes back with: an error code or a position. */
    const visit = async ([width, height], { at = NIGHT, zone = "America/Chicago", stored = null, place = 1, cities = null } = {}) => {
      const context = await browser.newContext({ serviceWorkers: "block", viewport: { width, height }, hasTouch: true, isMobile: true,
        timezoneId: zone, locale: "en-US", reducedMotion: "reduce", serviceWorkers: "block" });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.clock.setFixedTime(new Date(at));
      await page.addInitScript(([key, station, answer]) => {
        if (station !== null && localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(station));
        window.asked = 0;
        Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
          getCurrentPosition(yes, no) {
            window.asked++;
            if (answer === "later") window.answer = (coords) => yes({ coords });
            else if (typeof answer === "number") no({ code: answer });
            else yes({ coords: answer });
          },
        } });
      }, [KEY, stored, place]);
      // A city list held back until the driver lets it go, its Vilnius moved to `zone`.
      let letGo = () => {};
      if (cities === "held") {
        const held = new Promise((go) => { letGo = go; });
        await page.route("**/cities/cities.json", async (route) => {
          const list = await (await route.fetch()).json();
          list.zones = list.zones.map((z) => (z === "Europe/Vilnius" ? zone : z));
          await held;
          await route.fulfill({ json: list });
        });
      }
      await page.goto(url.href, { waitUntil: cities === null ? "networkidle" : "load" }); await onClock(page);
      await page.evaluate(() => document.fonts.ready);
      const el = (selector) => page.locator(selector);
      return { page, el, width, height, letGo: () => letGo(),
        saved: () => page.evaluate((key) => localStorage.getItem(key), KEY),
        done: async () => { assert.deepEqual(errors, []); await context.close(); } };
    };

    for (const size of SIZES) {
      const tag = `${engine} ${size.join("x")}`;

      /* ————— a first visit: a labelled guess, never saved ————— */
      let v = await visit(size);
      assert.equal(await v.el("#guess-words").innerText(), "Showing Chicago. Is that you?", tag);
      assert.equal(await v.el("#station").innerText(), "Chicago", `${tag}: the readout and the question name one place`);
      assert.match(await v.el("#when").innerText(), /Dec 21 · 7:30 pm/, `${tag}: the guess keeps the device's clock`);
      assert.match(await v.el("#tonight-line").textContent(), / until \d{1,2}:\d{2} [ap]m\.$/, `${tag}: the invitation is made for the guess`);
      assert.equal(await v.saved(), null, `${tag}: a guess was saved as if it were a choice`);
      assert.equal(await v.page.evaluate(() => window.asked), 0, `${tag}: asked for a location before being asked to`);
      const top = await v.page.evaluate(() => ({
        order: ["#guess", "#invite", "#stage"].map((s) => document.querySelector(s).getBoundingClientRect()).map((r) => [r.top, r.bottom]),
        targets: ["#guess-yes", "#guess-locate", "#guess-city", "#findit-open"].map((s) => document.querySelector(s).getBoundingClientRect()).map((r) => Math.min(r.width, r.height)),
        begin: document.querySelector("#findit-open").getBoundingClientRect().bottom,
        rows: new Set(["#guess-yes", "#guess-locate", "#guess-city"].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top))).size,
        wide: document.documentElement.scrollWidth - innerWidth }));
      if (size[0] >= 390) assert.equal(top.rows, 1, `${tag}: the three answers do not share a row`);
      assert(top.order[0][1] <= top.order[1][0] + 1 && top.order[1][1] <= top.order[2][0] + 1, `${tag}: question, invitation and dial collide`);
      assert(top.targets.every((t) => t >= 44), `${tag}: a target under 44px (${top.targets})`);
      assert(top.begin <= size[1], `${tag}: Find something is below the fold`);
      assert(top.wide <= 0, `${tag}: the page runs off the side`);
      await v.page.screenshot({ path: join(out, `${engine}-${size[0]}-guess.png`) });
      await v.page.reload({ waitUntil: "networkidle" }); await onClock(v.page);
      assert(await v.el("#guess").isVisible(), `${tag}: an unanswered question is asked again`);

      /* ————— refused: said where it was asked, and a way on ————— */
      await v.el("#guess-locate").tap();
      await v.el("#guess-status").filter({ hasText: "not sharing your location" }).waitFor();
      assert.match(await v.el("#guess-status").innerText(), /Choose a city instead\.$/);
      assert.equal(await v.el("#station").innerText(), "Chicago", `${tag}: a refusal moved the sky`);
      assert(await v.el("#guess-locate").isEnabled(), `${tag}: a refusal left the button dead`);
      assert.equal(await v.saved(), null, `${tag}: a refusal saved the guess`);
      await v.page.screenshot({ path: join(out, `${engine}-${size[0]}-refused.png`) });
      await v.page.getByRole("tab", { name: "Planets", exact: true }).tap();
      await v.el("#guess-city").tap();
      await v.page.waitForFunction(() => document.activeElement?.id === "city-in");
      await v.el("#city-in").fill("dallas");
      await v.el("#city-opt-0").tap();
      assert.equal(await v.el("#station").innerText(), "Dallas");
      assert(await v.el("#guess").isHidden(), `${tag}: a chosen city is still questioned`);
      assert.match(await v.saved(), /Dallas/);
      await v.page.reload({ waitUntil: "networkidle" }); await onClock(v.page);
      assert.equal(await v.el("#station").innerText(), "Dallas", `${tag}: the choice was not kept`);
      assert(await v.el("#guess").isHidden());
      await v.done();

      /* ————— "Yes" ————— */
      v = await visit(size, { place: "later" });
      await v.el("#guess-locate").tap();
      await v.el("#guess-status").filter({ hasText: "Finding where you are" }).waitFor();
      await v.el("#guess-yes").tap();
      await v.el("#guess").waitFor({ state: "hidden" });
      const chicago = { lat: 41.85, lon: -87.65, tz: "America/Chicago", city: "Chicago, Illinois, US" };
      assert.deepEqual(JSON.parse(await v.saved()), chicago, `${tag}: Yes did not save the city`);
      assert.equal(await v.page.evaluate(() => document.activeElement?.id), "findit-open", `${tag}: Yes dropped the focus`);
      await v.page.evaluate(() => window.answer({ latitude: 10, longitude: 20 }));
      assert.deepEqual(JSON.parse(await v.saved()), chicago, `${tag}: a late location took back a choice`);
      assert.equal(await v.el("#station").innerText(), "Chicago");
      await v.page.reload({ waitUntil: "networkidle" }); await onClock(v.page);
      assert(await v.el("#guess").isHidden(), `${tag}: a yes is asked about again`);
      await v.done();

      /* ————— a clock that names no place ————— */
      v = await visit(size, { zone: "UTC" });
      assert.equal(await v.el("#guess-words").innerText(), "We do not know where you are yet.", tag);
      assert(await v.el("#guess-yes").isHidden(), `${tag}: nothing to say yes to`);
      assert.doesNotMatch(await v.el("#guess").innerText(), /\d/, `${tag}: numbers read out as a place`);
      for (const s of ["#guess-locate", "#guess-city"]) assert((await v.el(s).boundingBox()).height >= 44, `${tag}: ${s}`);
      await v.page.screenshot({ path: join(out, `${engine}-${size[0]}-unknown.png`) });
      await v.el("#bar [data-go=home]").tap();
      await v.el("#home-go").tap();
      const walk = await v.el("#experience").innerText();
      assert.match(walk, /We do not know where you are yet/, `${tag}: the walk hides that the place is unknown`);
      assert.doesNotMatch(walk, /\d°/, `${tag}: the walk reads out coordinates`);
      await v.done();

      /* ————— a guess that names no town, made again ————— */
      const UNKNOWN = "We do not know where you are yet.";
      const words = () => v.el("#guess-words").innerText();
      const settle = async () => {
        const came = v.page.waitForResponse("**/cities/cities.json");
        v.letGo();
        await came;
        await v.page.waitForTimeout(400);
      };
      v = await visit(size, { zone: "Etc/GMT-2", cities: "held" });
      assert.equal(await words(), UNKNOWN, tag);
      await v.el("#guess-city").tap();
      await settle();
      assert.equal(await words(), UNKNOWN, `${tag}: the editor was closed under the viewer's hands`);
      assert.equal(await v.page.evaluate(() => document.activeElement?.id), "city-in");
      await v.el("#station").tap();
      assert.equal(await words(), "Showing Vilnius. Is that you?", `${tag}: the guess was not made again on leaving the editor`);
      assert(await v.el("#guess-yes").isVisible());
      assert.equal(await v.saved(), null, `${tag}: a better guess is still not a choice`);
      await v.done();

      v = await visit(size, { zone: "Etc/GMT-2", cities: "held" });
      await v.page.evaluate(() => document.querySelector("#earth-open").click());
      await v.el("#earth-lat").evaluate((e) => { e.value = "10"; e.dispatchEvent(new Event("input", { bubbles: true })); });
      await v.el("#earth-preview").click();
      assert(await v.el("#guess").isHidden());
      await settle();
      await v.el("#preview-revert").click();
      assert.equal(await words(), "Showing Vilnius. Is that you?", `${tag}: the guess was not made again after a preview`);
      assert.equal(await v.saved(), null, `${tag}: undoing a preview saved the guess`);
      await v.done();

      /* ————— allowed ————— */
      v = await visit(size, { place: { latitude: 41.5, longitude: -90.5 } });
      await v.el("#guess-locate").tap();
      await v.el("#guess").waitFor({ state: "hidden" });
      assert.deepEqual(JSON.parse(await v.saved()), { lat: 41.5, lon: -90.5 });
      await v.done();

      /* ————— a stored station wins ————— */
      v = await visit(size, { stored: { lat: 35.69, lon: 139.69, tz: "Asia/Tokyo", city: "Tokyo, Tokyo, JP" } });
      assert.equal(await v.el("#station").innerText(), "Tokyo", `${tag}: the time zone overrode a stored station`);
      assert(await v.el("#guess").isHidden(), `${tag}: a stored station is questioned`);
      assert.match(await v.el("#when").innerText(), /Dec 22 · 10:30 am/, `${tag}: a stored city keeps its own clock`);
      await v.done();

      /* ————— the darkened hours, at noon and by night ————— */
      for (const at of [NOON, NIGHT]) {
        v = await visit(size, { at, stored: { lat: 41.85, lon: -87.65, tz: "America/Chicago", city: "Chicago, Illinois, US" } });
        const dialog = v.el("#darkened-dialog");
        await v.el("#darkened-open").focus();
        await v.page.keyboard.press("Enter");
        await dialog.waitFor();
        const words = await dialog.innerText();
        assert.match(words, /“And when the sixth hour had come, there was darkness over the whole land until the ninth hour\.”/);
        assert.match(words, /Mark 15:33 · ESV/i);
        assert.equal(/^Tomorrow in Chicago/m.test(words), at === NIGHT, "after sunset the hours are tomorrow's");
        assert.match(words, /To(?:day|morrow) in Chicago the sixth hour comes at 11:4\d am and the ninth at 2:0\d pm\. Each of these hours lasts 46 minutes\./);
        const box = await dialog.evaluate((d) => { const r = d.getBoundingClientRect();
          return { in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, wide: d.scrollWidth - d.clientWidth,
            close: document.querySelector("#darkened-close").getBoundingClientRect().height,
            type: Math.min(...[...d.querySelectorAll("p,button,cite,h2")].map((e) => parseFloat(getComputedStyle(e).fontSize))) }; });
        assert(box.in && box.wide <= 0, `${tag}: the darkened hours run off the screen`);
        assert(box.close >= 44 && box.type >= 14, `${tag}: ${JSON.stringify(box)}`);
        if (at === NIGHT) await v.page.screenshot({ path: join(out, `${engine}-${size[0]}-darkened.png`) });
        await v.page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        assert.equal(await v.page.evaluate(() => document.activeElement?.id), "darkened-open", `${tag}: focus did not come back`);
        // The arc itself: about 1:20 pm on the band, clear of the noon Sun.
        await v.el("#sky").scrollIntoViewIfNeeded();
        const sky = await v.el("#sky").boundingBox();
        const turn = (13.33 / 24) * 2 * Math.PI + Math.PI / 2, r = sky.width * 0.365;
        await v.page.touchscreen.tap(sky.x + sky.width / 2 + Math.cos(turn) * r, sky.y + sky.height / 2 + Math.sin(turn) * r);
        await dialog.waitFor();
        assert(await v.el("#earth-dialog").isHidden());
        await v.el("#darkened-close").tap();
        await dialog.waitFor({ state: "hidden" });
        await v.done();
      }
      console.log(`firstsky: ${tag} passed`);
    }
  } finally { await browser.close(); }
}
console.log("firstsky: OK");
