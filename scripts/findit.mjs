// Drive "Find it" (DEC-074) from its door to every way out, in Chromium and in
// WebKit:
//   1. at four sizes: a phone that only follows the words arrives at "Look
//      here"; the words and the far arrow agree; nothing is clipped, small or
//      over the middle; and in red light no pixel is anything but red;
//   2. line it up: too far asks once more, a tap means it, a sensor gap says the
//      line-up is lost, "Not now" is remembered, and an unsure compass keeps the
//      arrow and shows no picture;
//   3. the camera: off until asked, explained once, red from its first frame,
//      every track ended on every way out, a refusal costs nothing;
//   4. motion refused, no compass, and silence each say so and keep the words;
//   5. sensors, camera and drawing stop on Close, Back, Escape, "I see it", a
//      hidden page and pagehide; focus goes home;
//   6. by day the Sun is warned about, and an empty sky and a guessed place are
//      told kindly;
//   7. over Begin tonight it closes alone and hands back what happened, once;
//   8. the spoken line is quiet, hands may shake at an edge, and less motion
//      means about one step a second;
//   9. the truth: an iPhone and an Android whose compasses are wrong are lined up
//      on the Moon and swept to Jupiter, and picture, arrow, ring and words are
//      measured at every step against where the phone really points;
//  10. the glass is shared fairly: on the way to four different things no name on
//      the sky lies under the arrow, the words or the buttons, the arrow stands
//      on no other light, a swaying hand makes nothing flash, and the words read
//      over a white camera picture;
//  11. nothing is taken for granted: an Android compass shows no picture before a
//      line-up, the Sun is warned about with a compass 45 degrees out, a light at
//      the wrong height is refused twice, only a real light is offered to line up
//      on, a camera can be turned off in a silence, and "Not now" is the end of it.
//
// The phone and, in WebKit, the camera are stand-ins. Only a real iPhone and a
// real Android phone outdoors can prove that the picture lines up with the sky.
//
// usage: node scripts/findit.mjs [http://127.0.0.1:4173/] [folder for screenshots] [truth|fair]
// Uses the review pipeline's pinned Playwright (npm ci --prefix scripts/review).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const playwright = createRequire(new URL("./review/package.json", import.meta.url))("playwright");

const target = new URL(process.argv[2] ?? "http://127.0.0.1:4173/");
assert(["localhost", "127.0.0.1"].includes(target.hostname) && target.protocol === "http:", "drive a local preview only");
const shots = process.argv[3];
if (shots) mkdirSync(shots, { recursive: true });

/** 7 pm on 17 December 2026 near New York: a half Moon high in the south. */
const DARK = "2026-12-18T00:00:00.000Z";
const MOON = [196, 54];
/** 2:30 pm the next day: the Moon is up in the east, the Sun in the southwest. */
const DAY = "2026-12-18T19:30:00.000Z";
const DAY_MOON = [97, 23], SUN = [217, 17];
/** 11 am on 5 December: nothing but the Sun. */
const BARE_DAY = "2026-12-05T16:00:00.000Z";
/** Before dawn that day: Moon, Venus and Jupiter, so there is a choice. */
const DAWN = "2026-12-05T10:30:00.000Z";
const HERE = { lat: 40, lon: -74 };
const SIZES = [[320, 568], [390, 844], [844, 390], [820, 1180]];

/** Runs before the page: a held phone, counted listeners, a recorded camera. */
function standIns({ station, sensor, cam }) {
  localStorage.clear();
  if (station) localStorage.setItem("day4-observatory.station", JSON.stringify(station));
  let Sensor;
  if (sensor !== "none") {
    Sensor = class extends Event {};
    if (sensor === "denied" || sensor === "granted") {
      // iOS answers only inside a tap: note whether we were asked in one.
      Sensor.requestPermission = () => { window.__askedInTap = window.__tapping === true; return Promise.resolve(sensor); };
    }
  }
  Object.defineProperty(window, "DeviceOrientationEvent", { configurable: true, value: Sensor });
  const live = window.__sensors = new Set();
  const add = window.addEventListener.bind(window), remove = window.removeEventListener.bind(window);
  window.addEventListener = (type, ...rest) => { if (/^deviceorientation/.test(type)) { live.add(type); window.__flat = 12; } add(type, ...rest); };
  window.removeEventListener = (type, ...rest) => { if (/^deviceorientation/.test(type)) live.delete(type); remove(type, ...rest); };
  // An iPhone's compass is believed only while the phone lies flat, so it lies
  // flat for a moment whenever the page has to learn north again.
  window.__flat = 0;
  add("visibilitychange", () => { window.__flat = 12; });
  for (const type of ["deviceorientation", "deviceorientationabsolute"]) add(type, (e) => { if (e.isTrusted) e.stopImmediatePropagation(); });
  add("click", () => { window.__tapping = true; }, true);
  add("click", () => { window.__tapping = false; });

  // Exactly these events instead, when a clause works out its own.
  window.__events = null;
  setInterval(() => {
    for (const { type, ...fields } of window.__events ?? []) window.dispatchEvent(Object.assign(new Event(type), fields));
  }, 33);

  // A phone held toward (az, alt), about thirty times a second while held.
  window.__pose = null;
  window.__android = false; // its compass event alone, which states no error
  window.__accuracy = 10; // what the iPhone says of its compass
  window.__error = 0; // and how far out it really is
  let at = null;
  const pace = [0, 0];
  setInterval(() => {
    const to = window.__pose;
    if (to === null) { window.__flat = 12; return; }
    if (window.__mute) return;
    // An arm gathers pace. The tracker takes a leap for a sensor that started again.
    const step = (i, by) => {
      const most = Math.min(12, Math.abs(by)), next = Math.max(pace[i] - 3, Math.min(pace[i] + 3, by));
      return (pace[i] = Math.max(-most, Math.min(most, next)));
    };
    if (at === null) at = to;
    else at = [at[0] + step(0, ((to[0] - at[0] + 540) % 360 + 360) % 360 - 180), at[1] + step(1, to[1] - at[1])];
    const p = at, heading = ((p[0] % 360) + 360) % 360, told = (heading + window.__error + 360) % 360;
    const e = new Event(window.__android ? "deviceorientationabsolute" : "deviceorientation");
    Object.assign(e, { alpha: (360 - (window.__android ? told : heading)) % 360, beta: 90 + p[1], gamma: 0 });
    if (window.__android) e.absolute = true;
    else {
      if (window.__flat-- > 0) e.beta = 0;
      Object.assign(e, { webkitCompassHeading: told, webkitCompassAccuracy: window.__accuracy });
    }
    // The longest silence between two readings: past a second, a line-up is rightly let go.
    const now = performance.now();
    window.__silence = Math.max(window.__silence ?? 0, now - (window.__told ?? now));
    window.__told = now;
    window.dispatchEvent(e);
  }, 33);

  const frames = window.__frames = { asked: 0 };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => { if (document.getElementById("findit")?.open) frames.asked++; return raf(f); };
  window.__buzz = [];
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: (n) => { window.__buzz.push(n); return true; } });

  const tracks = window.__tracks = [];
  const real = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  window.__camGate = null;
  const getUserMedia = async (ask) => {
    window.__camAsk = ask;
    if (window.__camGate !== null) await window.__camGate;
    if (cam === "denied") throw Object.assign(new Error("no"), { name: "NotAllowedError" });
    if (cam === "missing") throw Object.assign(new Error("no"), { name: "NotFoundError" });
    let stream;
    if (cam === "real") stream = await real(ask);
    else {
      const track = { kind: "video", readyState: "live", stop() { this.readyState = "ended"; }, addEventListener() {}, removeEventListener() {} };
      stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    }
    tracks.push(...stream.getTracks());
    return stream;
  };
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  if (cam !== "real") {
    // This engine has no pretend camera: a bright picture stands in for one.
    let held = null;
    Object.defineProperty(HTMLMediaElement.prototype, "srcObject", { configurable: true, get: () => held, set(v) {
      held = v;
      this.style.background = v === null ? "" : cam === "white" ? "#fff" : "linear-gradient(135deg,#fff,#0af 50%,#0f0)";
    } });
    HTMLMediaElement.prototype.play = async () => {};
  }
  window.__hidden = (hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  };
}

const done = async (page) => {
  assert.deepEqual(page.errors, [], page.errors.join("\n"));
  await page.context().close();
};
const text = (page, sel) => page.locator(sel).innerText();
const words = (page) => page.locator(".fi-words").textContent();
const stage = (page) => page.locator("#findit").getAttribute("data-stage");
const wait = (page, ms) => page.evaluate((n) => new Promise((r) => setTimeout(r, n)), ms);
const pose = async (page, at, ms = 800) => { await page.evaluate((p) => { window.__pose = p; }, at); await wait(page, ms); };
const tap = (page, id) => page.locator(id).click();
const until = (page, sel, re, timeout = 12000) =>
  page.waitForFunction(([s, r]) => new RegExp(r).test(document.querySelector(s)?.textContent ?? ""), [sel, re.source], { timeout });
const arrowShown = (page) => page.locator(".fi-arrow").evaluate((e) => e.style.opacity);
const gone = (page) => page.locator("#findit").waitFor({ state: "hidden" });

async function stopped(page, where) {
  const left = await page.evaluate(async () => {
    const before = window.__frames.asked;
    window.__flat = 0;
    await new Promise((r) => setTimeout(r, 200));
    return {
      sensors: [...window.__sensors], tracks: window.__tracks.map((t) => t.readyState),
      video: document.querySelector(".fi-video").srcObject === null, frames: window.__frames.asked - before,
    };
  });
  assert.deepEqual(left.sensors, [], `${where}: sensors still run`);
  assert(left.tracks.every((t) => t === "ended"), `${where}: the camera still runs (${left.tracks})`);
  assert(left.video, `${where}: the video still holds the camera`);
  assert.equal(left.frames, 0, `${where}: it still draws`);
}

/** What must be true of every screen at every size. */
async function fits(page, where) {
  const wrong = await page.evaluate(() => {
    const out = [], dialog = document.getElementById("findit"), box = dialog.getBoundingClientRect();
    if (Math.abs(box.width - innerWidth) > 1 || Math.abs(box.height - innerHeight) > 1) out.push(`the screen is ${box.width}x${box.height}`);
    const body = dialog.querySelector(".fi-body"), foot = dialog.querySelector(".fi-foot");
    const all = [...dialog.querySelectorAll("button, h2, p, li, .fi-thing span")]
      .filter((e) => e.getClientRects().length > 0 && !e.matches(".fi-status") && e.textContent.trim() !== "");
    for (const e of all) {
      const r = e.getBoundingClientRect(), name = `${e.tagName}.${e.className} "${e.textContent.slice(0, 30)}"`;
      if (r.left < -0.5 || r.right > innerWidth + 0.5) out.push(`${name} leaves the screen: ${r.left}..${r.right}`);
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") out.push(`${name} is cut: ${e.scrollWidth} > ${e.clientWidth}`);
      if (!body.contains(e) && (r.top < -0.5 || r.bottom > innerHeight + 0.5)) out.push(`${name} is off the screen: ${r.top}..${r.bottom}`);
      if (parseFloat(getComputedStyle(e).fontSize) < 18) out.push(`${name} is ${getComputedStyle(e).fontSize}`);
      if (e.tagName === "BUTTON" && (r.width < 47.9 || r.height < 47.9)) out.push(`${name} is ${r.width}x${r.height}`);
    }
    const own = all.filter((e) => !body.contains(e) && (e.tagName === "BUTTON" || e.matches(".fi-title, .fi-words, .fi-hint, .fi-verse, .fi-steps li, .fi-notice p")));
    const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    own.forEach((a, i) => own.slice(i + 1).forEach((b) => {
      if (hit(a.getBoundingClientRect(), b.getBoundingClientRect())) out.push(`"${a.textContent.slice(0, 24)}" lies on "${b.textContent.slice(0, 24)}"`);
    }));
    if (["find", "line"].includes(dialog.dataset.screen)) {
      const c = { left: innerWidth / 2 - 30, right: innerWidth / 2 + 30, top: innerHeight / 2 - 30, bottom: innerHeight / 2 + 30 };
      for (const e of own) if (hit(e.getBoundingClientRect(), c)) out.push(`"${e.textContent.slice(0, 24)}" covers the middle`);
    } else if (body.getBoundingClientRect().bottom > foot.getBoundingClientRect().top + 0.5) out.push("the list runs under the buttons");
    if (body.scrollWidth > body.clientWidth) out.push("the list scrolls sideways");
    return out;
  });
  assert.deepEqual(wrong, [], `${where}:\n  ${wrong.join("\n  ")}`);
}

/** Read the screenshot itself: red light may show nothing but red. */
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
      if (d[i] > 45) lit++;
      if (Math.max(d[i + 1], d[i + 2]) > d[i] * 0.42 + 8) {
        bad++;
        sample ||= `rgb(${d[i]},${d[i + 1]},${d[i + 2]}) at ${(i / 4) % c.width},${Math.floor(i / 4 / c.width)}`;
      }
    }
    return { bad, sample, lit, all: d.length / 4 };
  }, png);
  assert.equal(worst.bad, 0, `${where}: ${worst.bad} pixels in red light are not red, first ${worst.sample}`);
  assert(worst.lit > 500, `${where}: red light shows almost nothing`);
  return worst.lit / worst.all;
}
async function redToo(page, where) {
  await tap(page, "#fi-red");
  await wait(page, 150);
  await onlyRed(page, where);
  await tap(page, "#fi-red");
}

/* ————— the truth: a phone worked out here, sharing no code with the page ————— */

const { Body, Equator, Horizon, Observer } = createRequire(new URL("../web/package.json", import.meta.url))("astronomy-engine");
const RAD = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a, p, b, q) => a.map((v, i) => v * p + b[i] * q);
const unit = (a) => plus(a, 1 / Math.hypot(...a), a, 0);
const turned = (v, axis, deg) => plus(plus(v, Math.cos(deg * RAD), cross(axis, v), Math.sin(deg * RAD)), 1, axis, dot(axis, v) * (1 - Math.cos(deg * RAD)));
const apart = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / RAD;
const mod = (deg) => ((deg % 360) + 360) % 360;
const signed = (deg) => mod(deg + 180) - 180;
/** East, north, up. */
function really(body) {
  const when = new Date(DAWN), here = new Observer(HERE.lat, HERE.lon, 0);
  const e = Equator(body, when, here, true, true), h = Horizon(when, here, e.ra, e.dec, "normal");
  const level = Math.cos(h.altitude * RAD);
  return [Math.sin(h.azimuth * RAD) * level, Math.cos(h.azimuth * RAD) * level, Math.sin(h.altitude * RAD)];
}
/** The screen as really held: camera along `forward`, leaning `roll` clockwise. */
function held(forward, roll) {
  const level = unit(cross(forward, [0, 0, 1]));
  const right = turned(level, forward, roll);
  return { forward, right, up: cross(right, forward) };
}
/** What the sensors make of that: W3C angles, from a gravity `tilt` degrees out,
 * with the bearing `yaw` degrees too great. */
function angles({ forward, right, up }, sideways, tilt, yaw) {
  // On its side, turned to the left: the phone's own right edge is on top.
  let x = sideways ? up : right, y = sideways ? right.map((v) => -v) : up, z = forward.map((v) => -v);
  [x, y, z] = [x, y, z].map((v) => turned(turned(v, right, tilt), [0, 0, 1], -yaw));
  let alpha = Math.atan2(-y[0], y[1]) / RAD, beta = Math.asin(Math.max(-1, Math.min(1, y[2]))) / RAD, gamma = Math.atan2(-x[2], z[2]) / RAD;
  if (Math.abs(gamma) > 90) { alpha += 180; beta = 180 - beta; gamma -= Math.sign(gamma) * 180; }
  return { alpha: mod(alpha), beta: signed(beta), gamma, top: mod(Math.atan2(y[0], y[1]) / RAD) };
}
/** Notes where the page really draws: planets, the ring, in CSS px. */
function watchCanvas(angle) {
  Object.defineProperty(screen, "orientation", { configurable: true, value: { angle, type: angle ? "landscape-primary" : "portrait-primary", addEventListener() {}, removeEventListener() {} } });
  const p = CanvasRenderingContext2D.prototype, { arc, stroke, fill, fillText, setTransform } = p;
  let frame = null, open = null;
  const note = (c, x, y) => { const m = c.getTransform(), k = c.canvas.width / innerWidth; return [(m.a * x + m.c * y + m.e) / k, (m.b * x + m.d * y + m.f) / k]; };
  window.__drawn = () => frame;
  // One pass of the page's own drawing is one frame.
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => raf((t) => { const was = frame; frame = { discs: [], rings: [], names: {}, boxes: [] }; f(t); if (frame.discs.length === 0 && was !== null && !frame.touched) frame = was; });
  // Every picture begins by covering the glass; some are drawn outside a frame.
  for (const name of ["fillRect", "clearRect"]) {
    const was = p[name];
    p[name] = function (x, y, w, h) {
      if (frame && x === 0 && y === 0 && w >= innerWidth && h >= innerHeight && this.canvas.matches(".fi-sky")) Object.assign(frame, { discs: [], rings: [], names: {}, boxes: [] });
      return was.call(this, x, y, w, h);
    };
  }
  p.setTransform = function (...a) { if (frame && this.canvas.matches(".fi-sky")) frame.touched = true; return setTransform.apply(this, a); };
  p.arc = function (x, y, r, ...rest) { open = this.canvas.matches(".fi-sky") ? { at: note(this, x, y), r } : null; return arc.call(this, x, y, r, ...rest); };
  p.fill = function (...a) { if (open && frame) frame.discs.push(open); return fill.apply(this, a); };
  p.stroke = function (...a) { if (open && frame && open.r > 25) frame.rings.push(open); return stroke.apply(this, a); };
  p.fillText = function (s, x, y) {
    if (frame && this.canvas.matches(".fi-sky")) {
      const [px, py] = frame.names[s] = note(this, x, y), half = this.measureText(s).width / 2, high = Number(/(\d+)px/.exec(this.font)[1]) / 2 - 2;
      if (this.globalAlpha > 0.05) frame.boxes.push({ s, x0: px - half, x1: px + half, y0: py - high, y1: py + high });
    }
    return fillText.call(this, s, x, y); };
}

async function truth(page, kind, sideways, shot) {
  const iphone = kind === "iphone", COMPASS = 24, TILT = 1.5, ZERO = 141;
  const moon = really(Body.Moon), goal = really(Body.Jupiter), way = apart(moon, goal);
  assert(way > 50 && way < 75, `the Moon and Jupiter should be about 60 degrees apart, not ${way.toFixed(1)}`);
  const [w, h] = sideways ? [844, 390] : [390, 844];
  const focal = Math.max(w, h) / 2 / Math.tan(34 * RAD);
  /** After the line-up Android's compass is dragged off further still. */
  let drag = 0;
  let pose = null;
  const hold = async (forward, roll, ms = 60) => {
    pose = held(forward, roll);
    const gyro = angles(pose, sideways, TILT, ZERO), compass = angles(pose, sideways, TILT, COMPASS + drag);
    const strip = ({ alpha, beta, gamma }) => ({ alpha, beta, gamma });
    const events = iphone
      ? [{ type: "deviceorientation", ...strip(gyro), webkitCompassHeading: compass.top, webkitCompassAccuracy: 12 }]
      : [{ type: "deviceorientation", absolute: false, ...strip(gyro) }, { type: "deviceorientationabsolute", absolute: true, ...strip(compass) }];
    await page.evaluate((e) => { window.__events = e; }, events);
    await wait(page, ms);
  };
  const sweep = async (from, to, rollFrom, rollTo, on = async () => {}) => {
    const total = apart(from, to), axis = unit(cross(from, to)), steps = Math.max(1, Math.ceil(total / 5));
    for (let i = 1; i <= steps; i++) {
      // An arm glides: five degrees in one event would be a sensor started again.
      for (let part = 3; part >= 0; part--) {
        const t = (i - part / 4) / steps;
        await hold(turned(from, axis, total * t), rollFrom + (rollTo - rollFrom) * t, part > 0 ? 40 : 60);
      }
      await on(i, steps);
    }
  };
  /** Where a true direction falls on the glass of the phone as really held. */
  const onGlass = (v) => {
    const z = dot(v, pose.forward);
    return { x: w / 2 + (focal * dot(v, pose.right)) / z, y: h / 2 - (focal * dot(v, pose.up)) / z, ahead: z > 0.1 };
  };
  /** Degrees between what is drawn at a pixel and the true thing. */
  const wrongBy = ([x, y], v) => apart(unit(plus(plus(pose.forward, focal, pose.right, x - w / 2), 1, pose.up, h / 2 - y)), v);
  const nearest = (list, v) => Math.min(...list.map((d) => wrongBy(d.at, v)));
  const look = () => page.evaluate(() => {
    const [x, y] = /translate\(([-\d.]+)px, ?([-\d.]+)px\)/.exec(document.querySelector(".fi-arrow").style.transform).slice(1).map(Number);
    const arrow = document.querySelector(".fi-arrow");
    return {
      ...window.__drawn(), stage: document.getElementById("findit").dataset.stage, words: document.querySelector(".fi-words").textContent,
      arrow: { x, y, turn: Number(/rotate\(([-\d.]+)deg/.exec(arrow.style.transform)[1]), shown: arrow.style.opacity === "1" },
    };
  });
  const planets = (seen) => seen.discs.filter((d) => Math.abs(d.r - 4.6) < 0.01);

  await tap(page, "#findit-open");
  await tap(page, "#fi-planet-Jupiter");
  // Laid flat, when an iPhone's compass is believed; then raised to Jupiter.
  const low = unit([goal[0], goal[1], -Math.hypot(goal[0], goal[1]) * 4]);
  await hold(low, 0, 1200);
  await sweep(low, goal, 0, 4);
  await wait(page, 1200);
  // Before the line-up an iPhone's picture is as wrong as its compass: the
  // measure can fail. Android owns to no error, so it is shown no picture yet.
  const first = planets(await look()), before = iphone ? nearest(first, goal) : NaN;
  if (iphone) assert(before > 10, `${kind}: a compass ${COMPASS} degrees out, and the picture only ${before.toFixed(1)} off: this test measures nothing`);
  else assert.equal(first.length, 0, `${kind}: a picture on a compass nobody vouches for`);

  await sweep(goal, moon, 4, 6);
  await tap(page, "#fi-line");
  for (let i = 0; i < 5 && !/Put the Moon/.test(await page.locator(".fi-steps").textContent()); i++) await tap(page, "#fi-other");
  await wait(page, 900);
  await tap(page, "#fi-main");
  assert.match(await text(page, ".fi-notice p"), /^Lined up/, `${kind}: the line-up did not take`);

  const most = { picture: 0, arrow: 0, steps: 0 };
  const agree = async (i, steps) => {
    if (!iphone) drag = (40 * i) / steps;
    await wait(page, 750);
    const seen = await look(), where = `${kind}, step ${i} of ${steps}`, at = onGlass(goal);
    const off = apart(pose.forward, goal);
    // The way it lies on the glass, clockwise from straight up.
    const truly = Math.atan2(dot(goal, pose.right), dot(goal, pose.up)) / RAD;
    if (seen.stage === "found") {
      assert(!seen.arrow.shown, `${where}: found, and the arrow still points`);
      assert(off < 9.5, `${where}: it says found from ${off.toFixed(1)} degrees away`);
      assert(seen.rings.length > 0, `${where}: found, with no ring`);
      assert(nearest(seen.rings, goal) < 1.5, `${where}: the ring is ${nearest(seen.rings, goal).toFixed(1)} degrees from Jupiter`);
    } else {
      assert(off > 4, `${where}: ${off.toFixed(1)} degrees away, and not found`);
      assert(seen.arrow.shown, `${where}: neither found nor led`);
      assert.equal(seen.rings.length, 0, `${where}: a ring before it is found`);
      const stray = Math.abs(signed(seen.arrow.turn - truly));
      if (off > 32) {
        // Far away it gives one plain movement at a time, so it may differ by half a right angle.
        assert(stray < 60, `${where}: "${seen.words}", arrow at ${seen.arrow.turn}, Jupiter lies at ${truly.toFixed(0)}`);
      } else if (off < 20) {
        assert(stray < 12, `${where}: the arrow is ${stray.toFixed(0)} degrees from the way to Jupiter`);
        most.arrow = Math.max(most.arrow, stray);
        const gap = Math.hypot(seen.arrow.x - at.x, seen.arrow.y - at.y);
        assert(gap > 80, `${where}: the arrow stands on the very thing it points at (${gap.toFixed(0)} px)`);
      }
      const right = /right/.test(seen.words) ? 1 : /left/.test(seen.words) ? -1 : 0;
      const higher = /higher|raise/i.test(seen.words) ? 1 : /lower/i.test(seen.words) ? -1 : 0;
      const turn = signed((Math.atan2(goal[0], goal[1]) - Math.atan2(pose.forward[0], pose.forward[1])) / RAD), lift = Math.asin(goal[2]) / RAD - Math.asin(pose.forward[2]) / RAD;
      assert(right === 0 || right * turn > -1.5, `${where}: "${seen.words}", and Jupiter is the other way`);
      assert(higher === 0 || higher * lift > -1.5, `${where}: "${seen.words}", and Jupiter is the other way`);
      assert(right !== 0 || higher !== 0, `${where}: "${seen.words}" moves nobody`);
    }
    if (off < 20 && at.x > 10 && at.x < w - 10 && at.y > 10 && at.y < h - 10) {
      const wrong = nearest(planets(seen), goal);
      assert(wrong < 1.5, `${where}: Jupiter is drawn ${wrong.toFixed(1)} degrees from where it is`);
      most.picture = Math.max(most.picture, wrong);
      most.steps++;
    }
    if (i === steps - 3) await shot("close");
  };
  await sweep(moon, goal, 6, sideways ? 9 : -9, agree);
  await wait(page, 700);
  const end = await look(), middle = Math.hypot(...((d) => [d.at[0] - w / 2, d.at[1] - h / 2])(planets(end).sort((a, b) => wrongBy(a.at, goal) - wrongBy(b.at, goal))[0]));
  const missed = Math.atan2(middle, focal) / RAD;
  assert(missed < 1.5, `${kind}: pointed straight at Jupiter, it is drawn ${missed.toFixed(2)} degrees from the middle`);
  assert.equal(end.stage, "found");
  assert.equal(end.words, "Look here");
  assert(most.steps >= 3, `${kind}: the picture was measured only ${most.steps} times`);
  await shot("there");
  return `${way.toFixed(0)} degrees from the Moon, Jupiter drawn ${missed.toFixed(2)} from the middle (${iphone ? before.toFixed(0) : "none shown"} before the line-up); on the way at worst ${most.picture.toFixed(2)}, arrow ${most.arrow.toFixed(0)}`;
}

// ENGINE=webkit drives one browser alone, so the two can run side by side.
for (const engine of process.env.ENGINE ? [process.env.ENGINE] : ["chromium", "webkit"]) {
  const browser = await playwright[engine].launch({
    // Desktop text smoothing lights single subpixels; phones do not use it.
    args: engine === "chromium" ? ["--disable-lcd-text", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] : [],
  });
  const working = engine === "chromium" ? "real" : "pretend";
  const say = (line) => console.log(`findit: ${engine} ${line}`);
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: join(shots, `${engine}-${name}.png`) }); };
  async function visit({ size = [390, 844], at = DARK, station = HERE, sensor = "plain", cam = working, motion = "no-preference", front = false } = {}) {
    const context = await browser.newContext({
      viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true,
      locale: "en-US", timezoneId: "America/New_York", reducedMotion: motion, serviceWorkers: "block",
      ...(engine === "chromium" ? { permissions: ["camera"] } : {}),
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(e.message));
    await page.clock.setFixedTime(new Date(at));
    await page.addInitScript(standIns, { station, sensor, cam });
    await page.goto(target.href, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    // The front door is the sky; "Find something" stands with the clock.
    if (!front) { await page.locator("#bar [data-go=more]").click(); await page.locator("#pg-clock").click(); }
    return page;
  }
  const open = async (options) => {
    const page = await visit(options);
    await tap(page, "#findit-open");
    await page.locator("#findit[open]").waitFor();
    return page;
  };
  /** On the Moon's screen, the offer to line up answered "Not now". */
  const finding = async (options, at, row = "#fi-moon-Moon") => {
    const page = await open(options);
    if (options.watch) await page.evaluate(watchCanvas, 0);
    await tap(page, row);
    await pose(page, at, 1300);
    if (await page.locator("#fi-no").isVisible()) await tap(page, "#fi-no");
    await wait(page, 700);
    return page;
  };

  try {
    const late = async () => {
    // ————— 7. over Begin tonight —————
    {
      const page = await visit();
      await tap(page, "#bar [data-go=home]");
      await tap(page, "#home-go");
      await tap(page, "#exp-next");
      await tap(page, "#exp-help");
      await page.locator("#findit[open]").waitFor();
      assert(await page.evaluate(() => window.__sensors.size > 0), "with a target, sensors start in the opening tap");
      const name = await text(page, "#fi-title");
      await tap(page, "#fi-red");
      await page.keyboard.press("Escape");
      await gone(page);
      await stopped(page, "Escape over the walk");
      assert(await page.locator("#experience[open]").isVisible(), "Escape took the walk away too");
      assert.equal(await page.locator("#exp-red").getAttribute("aria-pressed"), "true", "the red light did not come back with the viewer");
      await page.waitForFunction(() => document.activeElement?.id === "exp-help");
      await tap(page, "#exp-help");
      assert.equal(await page.locator("#fi-red").getAttribute("aria-pressed"), "true", "the red light did not go along");
      await wait(page, 100);
      await onlyRed(page, "over the walk");
      await tap(page, "#fi-main");
      assert.equal(await text(page, "#fi-main"), "Go on", "found on the walk, the way on is the walk's");
      await onlyRed(page, "found on the walk");
      await tap(page, "#fi-main");
      await gone(page);
      await page.locator(".exp-verse").waitFor();
      assert.equal(await text(page, "#exp-title"), name, "seeing it leads on to its story, one step and no further");
      say("over the walk: it closes alone, answers once, and carries the red light both ways");
      await done(page);
    }

    // ————— 8. quiet, steady, calm —————
    {
      const page = await finding({}, [MOON[0], MOON[1] - 27]);
      const count = await page.evaluate(async ([az, alt]) => {
        const screen = document.getElementById("findit");
        let spoken = 0, flips = 0;
        const a = new MutationObserver((l) => { spoken += l.length; });
        a.observe(document.querySelector(".fi-status"), { childList: true, characterData: true, subtree: true });
        let was = screen.dataset.stage;
        // A hand shaking two degrees about the edge of "close".
        for (let i = 0; i < 24; i++) {
          window.__pose = [az, alt + (i % 2 ? 2 : -2)];
          await new Promise((r) => setTimeout(r, 170));
          if (screen.dataset.stage !== was) { was = screen.dataset.stage; flips++; }
        }
        a.disconnect();
        return { spoken, flips };
      }, [MOON[0], MOON[1] - 25]);
      assert(count.spoken <= 3, `the spoken line chattered: ${count.spoken} changes in four seconds`);
      assert.equal(count.flips, 1, `at its edge it changed ${count.flips} times`);
      await done(page);
      const calm = await finding({ motion: "reduce" }, [MOON[0] - 100, 30]);
      const pace = await calm.evaluate(async () => {
        let n = 0;
        const o = new MutationObserver(() => { n++; });
        o.observe(document.querySelector(".fi-words"), { childList: true, characterData: true, subtree: true });
        const before = window.__frames.asked, began = performance.now();
        for (let i = 0; i < 40; i++) { window.__pose = [window.__pose[0] + 5, 30]; await new Promise((r) => setTimeout(r, 100)); }
        o.disconnect();
        return { moves: n, frames: window.__frames.asked - before, seconds: (performance.now() - began) / 1000 };
      });
      // Four seconds of sweeping, or longer on a busy machine: the pace is the promise.
      assert(pace.frames <= pace.seconds + 2, `less motion, and still ${pace.frames} frames in ${pace.seconds.toFixed(1)} seconds`);
      assert(pace.moves >= 1, "less motion must not mean no guidance");
      await pose(calm, [MOON[0] + 60, MOON[1]], 2500);
      assert.match(await words(calm), /left/, "the arrow is of no use with less motion");
      say("quiet, steady at an edge, and one step a second for less motion");
      await done(calm);
    }
    };
    if (process.argv[4] === "late") { await late(); continue; }

    // ————— 9. the truth —————
    for (const kind of ["fair", "look", "find", "line"].includes(process.argv[4]) ? [] : ["iphone", "android", "android-sideways"]) {
      const sideways = kind === "android-sideways";
      const page = await visit({ at: DAWN, size: sideways ? [844, 390] : [390, 844], sensor: kind === "iphone" ? "granted" : "plain" });
      await page.evaluate(watchCanvas, sideways ? 90 : 0);
      const worst = await truth(page, kind, sideways, (name) => shot(page, `truth-${kind}-${name}`));
      say(`truth, ${kind}: ${worst}`);
      await done(page);
    }
    // ————— 12. look around: the camera, and a name for everything in it —————
    if (!["fair", "find", "line"].includes(process.argv[4])) {
      const names = (page) => page.evaluate(() => Object.keys(window.__drawn()?.names ?? {}));
      const looking = async (options, at) => {
        const page = await visit({ ...options, front: true });
        await page.evaluate(watchCanvas, 0);
        assert.equal(await page.evaluate(() => window.__camAsk === undefined && window.__sensors.size === 0), true, "asked before the tap");
        await tap(page, "#home-camera");
        await page.locator("#findit.cam").waitFor();
        await pose(page, at, 1800);
        return page;
      };
      for (const size of SIZES) {
        const name = size.join("x");
        const page = await looking({ size, sensor: "granted" }, MOON);
        assert.equal(await page.evaluate(() => window.__askedInTap), true, "an iPhone gives its sensors only inside the tap");
        await until(page, ".fi-words", /^The Moon$/);
        await fits(page, `${name} looking`);
        await shot(page, `${name}-look-moon`);
        await pose(page, [300, 38], 3500);
        await shot(page, `${name}-look-away`);
        assert.doesNotMatch(await words(page), /Move slowly|The Moon/, `${name}: a shape in the middle, and no name`);
        // The smallest glass may have room only for the large word.
        if (size[0] > 320) await page.waitForFunction(() => {
          // A busy computer can stall this phone's compass: do as the screen then says.
          if (/quiet/.test(document.querySelector(".fi-words").textContent)) window.__flat = 12;
          return Object.keys(window.__drawn()?.names ?? {}).length >= 1;
        }, null, { timeout: 8000 }).catch(() => assert.fail(`${name}: a sky with no names`));
        await tap(page, "#fi-main");
        assert.match(await text(page, "#fi-title"), /What would you like to find/);
        assert(await page.evaluate(() => window.__tracks.every((t) => t.readyState === "ended")), "the camera runs behind the list");
        await tap(page, "#fi-close");
        await page.locator("#findit.cam").waitFor();
        await page.keyboard.press("Escape");
        await gone(page);
        await stopped(page, `${name} looking, closed`);
        await done(page);
      }
      // A compass that stops and starts again has lost its north, and an iPhone
      // finds it only lying flat: the words must say so, and be right.
      const lost = await looking({}, MOON);
      await until(lost, ".fi-words", /^The Moon$/);
      await lost.evaluate(() => { window.__mute = true; });
      await until(lost, ".fi-words", /The compass is quiet/);
      await lost.evaluate(() => { window.__mute = false; });
      await wait(lost, 1500);
      assert.match(await text(lost, ".fi-hint"), /Hold the phone flat for a moment/, "nothing says how to bring the names back");
      await fits(lost, "look, compass quiet");
      await shot(lost, "look-quiet");
      await lost.evaluate(() => { window.__flat = 12; });
      await until(lost, ".fi-words", /^The Moon$/);
      await done(lost);
      const day = await looking({ at: DAY }, DAY_MOON);
      await until(day, ".fi-words", /^The Moon$/);
      await pose(day, [30, 50], 1500);
      assert((await names(day)).length >= 1, "by day the hidden stars are named too");
      await shot(day, "look-day");
      await pose(day, SUN, 2500);
      assert.match(await text(day, ".fi-notice p"), /Sun .*close.*Do not look/);
      assert.equal((await names(day)).length, 0, "a name beside the Sun leads an eye to it");
      await shot(day, "look-sun");
      await done(day);

      const android = await visit({ front: true });
      await android.evaluate(() => { window.__android = true; });
      await android.evaluate(watchCanvas, 0);
      await tap(android, "#home-camera");
      await pose(android, MOON, 1800);
      assert((await names(android)).length >= 1, "Android: a camera with no names on it");
      await until(android, ".fi-notice p", /Line up on .* the names will be truer/);
      await shot(android, "look-android");
      await tap(android, "#fi-yes");
      await wait(android, 300);
      await tap(android, "#fi-main");
      assert.match(await text(android, ".fi-notice p"), /^Lined up. The names will follow/);
      await android.evaluate(() => { window.__hidden(true); window.__hidden(false); });
      await until(android, ".fi-words", /Paused/);
      await tap(android, "#fi-main");
      await until(android, ".fi-words", /^The Moon$/);
      await done(android);
      // Told "Not now", the names stay, and so does the word that they may be off.
      const unsure = await visit({ front: true });
      await unsure.evaluate(() => { window.__android = true; });
      await unsure.evaluate(watchCanvas, 0);
      await tap(unsure, "#home-camera");
      await pose(unsure, MOON, 1800);
      await tap(unsure, "#fi-no");
      await wait(unsure, 500);
      assert.match(await text(unsure, ".fi-hint"), /^Names may be off\. /, "names from an unsure compass, and nothing says so");
      await fits(unsure, "look, unsure and answered");
      await shot(unsure, "look-unsure");
      // Turned off, the camera stays off: to the list and back, to a target, and
      // out of a pause. Only the viewer's own tap brings it back.
      const asks = () => unsure.evaluate(() => window.__tracks.length);
      await unsure.locator("#findit.cam").waitFor();
      await tap(unsure, "#fi-camera");
      const before = await asks();
      const stillOff = async (when) => {
        await wait(unsure, 500);
        assert.equal(await asks(), before, `${when}: the camera came back by itself`);
        assert.equal(await unsure.locator("#fi-camera").getAttribute("aria-pressed"), "false", when);
      };
      await tap(unsure, "#fi-main");
      await tap(unsure, "#fi-close");
      await stillOff("back from the list");
      await unsure.evaluate(() => { window.__hidden(true); window.__hidden(false); });
      await until(unsure, ".fi-words", /Paused/);
      await tap(unsure, "#fi-main");
      await stillOff("out of a pause");
      await tap(unsure, "#fi-main");
      await unsure.locator("#findit .fi-list button, #findit .fi-body button").first().tap();
      await unsure.locator("#findit[data-screen=find]").waitFor();
      await stillOff("on to a target");
      await tap(unsure, "#fi-camera");
      await unsure.locator("#findit.cam").waitFor();
      await done(unsure);

      { // "Less motion" shows each name at once; turned off again, no older name comes back.
        const page = await looking({}, MOON);
        await until(page, ".fi-words", /^The Moon$/);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await pose(page, [300, 38], 3500);
        assert.doesNotMatch(await words(page), /The Moon/, "with less motion the name stayed behind");
        await page.evaluate(() => {
          const at = document.querySelector(".fi-words");
          window.__said = [];
          new MutationObserver(() => window.__said.push(at.textContent)).observe(at, { childList: true, characterData: true, subtree: true });
        });
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await wait(page, 1500);
        const said = await page.evaluate(() => window.__said);
        assert(!said.includes("The Moon"), `an older name came back: ${said.join(" / ")}`);
        await done(page);
      }

      for (const cam of ["denied", "missing"]) {
        const page = await visit({ cam, front: true });
        await tap(page, "#home-camera");
        await pose(page, MOON, 1500);
        await until(page, ".fi-words", /^The Moon$/);
        await shot(page, `look-camera-${cam}`);
        await done(page);
      }
      const desk = await visit({ sensor: "none", front: true });
      await tap(desk, "#home-camera");
      await until(desk, ".fi-hint", /Find something/);
      await fits(desk, "looking with no compass");
      await done(desk);
      say("look around: camera and names from one tap, by night and by day, never by the Sun, on both kinds of phone");
    }
    if (process.argv[4] === "look") continue;
    if (process.argv[4] === "truth") continue; // the clause to repeat while working on the tracker or the picture

    if (process.argv[4] !== "fair") {
    // ————— 1. the way there —————
    for (const size of process.argv[4] === "line" ? [] : SIZES) { // "line" starts at the line-up
      const name = size.join("x");
      const page = await open({ size });
      assert.equal(await text(page, "#fi-title"), "What would you like to find?");
      assert.equal(await page.evaluate(() => document.activeElement?.id), "fi-title", "focus is not on the heading");
      assert.equal(await page.evaluate(() => window.__sensors.size), 0, "sensors run before anyone asked");
      assert.equal(await text(page, "#fi-moon-Moon .fi-name"), "The Moon");
      await fits(page, `${name} list`);
      await shot(page, `${name}-1-list`);
      await redToo(page, `${name} list`);
      await tap(page, "#fi-moon-Moon");
      assert(await page.evaluate(() => window.__sensors.size > 0), "the tap on a row did not start the sensors");
      await fits(page, `${name} starting`);
      await pose(page, [20, -40]);
      assert.match(await text(page, ".fi-notice p"), /^Line up on the Moon first\?/);
      assert.equal(await text(page, "#fi-main"), "I see the Moon", "the big button must name what it is about");
      await fits(page, `${name} offer`);
      await shot(page, `${name}-2-offer`);
      await redToo(page, `${name} offer`);
      await tap(page, "#fi-no");
      let az = 20, alt = -40, moves = 0;
      const seen = new Set();
      for (; moves < 90; moves++) {
        await pose(page, [az, alt], 550);
        const now = await stage(page), w = await words(page);
        if (now === "found") break;
        const turn = await page.locator(".fi-arrow").evaluate((e) => Number(/rotate\(([-\d.]+)deg/.exec(e.style.transform)[1]));
        assert.equal(await arrowShown(page), "1", `${name}: no arrow while "${w}"`);
        if (now === "far") {
          const says = /right/.test(w) ? 90 : /left/.test(w) ? -90 : /lower/i.test(w) ? 180 : 0;
          const off = Math.abs((((turn - says) % 360) + 540) % 360 - 180);
          assert(off < 30, `${name}: "${w}" but the arrow stands at ${turn}`);
        }
        if (!seen.has(now)) {
          seen.add(now);
          await fits(page, `${name} ${now}`);
          await shot(page, `${name}-3-${now}`);
          await redToo(page, `${name} ${now}`);
        }
        const by = /little/i.test(w) ? 5 : 22;
        if (/right/.test(w)) az += by;
        else if (/left/.test(w)) az -= by;
        else if (/higher|raise/i.test(w)) alt += by;
        else if (/lower/i.test(w)) alt -= by;
        else assert.fail(`it said "${w}", which moves nobody`);
      }
      assert.deepEqual([...seen], ["far", "close"], "far, then close, then found");
      assert.equal(await words(page), "Look here", "following the words does not arrive");
      await wait(page, 1100);
      assert.equal(await arrowShown(page), "0", "the arrow still points after arrival");
      assert.match(await page.locator(".fi-words").evaluate((e) => getComputedStyle(e).textDecorationLine), /underline/, "arrival needs more than a colour");
      assert.deepEqual(await page.evaluate(() => window.__buzz), [30], "one buzz on arrival");
      await fits(page, `${name} found`);
      await shot(page, `${name}-4-found`);
      await tap(page, "#fi-red");
      await wait(page, 200);
      await onlyRed(page, `${name} found`);
      await shot(page, `${name}-4-found-red`);
      await tap(page, "#fi-main");
      assert.equal(await words(page), "You found it.");
      assert.equal((await page.evaluate(() => window.__buzz)).length, 2, "and one more for having found it");
      await fits(page, `${name} the moment`);
      await shot(page, `${name}-5-joy`);
      await onlyRed(page, `${name} the moment`);
      // Its stars lit, it rests: the hand still moves the sensors, and nothing is drawn for that.
      await wait(page, 2800);
      const drawn = await page.evaluate(async () => {
        const before = window.__frames.asked;
        await new Promise((r) => setTimeout(r, 600));
        return window.__frames.asked - before;
      });
      assert(drawn < 3, `found, and still drawn ${drawn} times in 0.6 s`);
      await tap(page, "#fi-main");
      assert.match(await text(page, ".fi-seen"), /You found the Moon/);
      await fits(page, `${name} list again`);
      await tap(page, "#fi-close");
      await gone(page);
      await stopped(page, `${name} closed`);
      assert.equal(await page.evaluate(() => document.activeElement?.id), "findit-open", "focus goes back to the door");
      say(`${name}: the words arrive after ${moves} moves, everything fits, red is only red`);
      await done(page);
    }

    // ————— 2. line it up —————
    for (const size of SIZES) {
      const name = size.join("x");
      const page = await open({ size });
      await tap(page, "#fi-moon-Moon");
      await pose(page, [20, 52], 800);
      await tap(page, "#fi-yes");
      assert.equal((await page.locator(".fi-steps li").allTextContents()).join(" "), "Put the Moon in the middle of the screen, then tap “It is in the middle”.");
      const mid = await page.locator(".fi-cross").boundingBox();
      assert(Math.abs(mid.x + mid.width / 2 - size[0] / 2) < 1 && Math.abs(mid.y + mid.height / 2 - size[1] / 2) < 1, "the crosshair is not in the middle");
      assert.equal(await page.locator(".fi-arrow").evaluate((e) => getComputedStyle(e).opacity), "0", "the arrow lies on the crosshair");
      await fits(page, `${name} line up`);
      await shot(page, `${name}-5-line`);
      await redToo(page, `${name} line up`);
      await tap(page, "#fi-main");
      assert.match(await words(page), /surely the Moon/);
      assert.equal(await text(page, "#fi-main"), "Yes, that is the Moon");
      // The second half of a double tap is not a second opinion.
      await page.locator("#fi-main").dispatchEvent("click");
      assert.equal(await page.locator("#findit").getAttribute("data-screen"), "line", "a bounce was taken for a yes");
      await fits(page, `${name} too far`);
      await shot(page, `${name}-6-too-far`);
      await wait(page, 750);
      await tap(page, "#fi-main");
      assert.equal(await text(page, ".fi-notice p"), "Lined up. The arrow and the picture will follow.");
      await wait(page, 700);
      assert.equal(await stage(page), "found", "lined up on it, and not found");
      await fits(page, `${name} lined up`);
      await shot(page, `${name}-7-lined`);
      // The correction carries: from here the phone turned 60 degrees right.
      const said = await page.evaluate(async () => {
        const at = document.querySelector(".fi-words"), all = [];
        const o = new MutationObserver(() => all.push(at.textContent));
        o.observe(at, { childList: true, characterData: true, subtree: true });
        window.__pose = [80, 52];
        await new Promise((r) => setTimeout(r, 1500));
        o.disconnect();
        return all;
      });
      assert(!said.some((w) => /right/.test(w)), `leaving it to the right, the way back was called: ${said.join(" / ")}`);
      const after = await words(page), silence = await page.evaluate(() => Math.round(window.__silence));
      assert.equal(after, "Turn left", `it says "${after}"; the notice: "${await page.locator(".fi-notice p").textContent()}"; the sensor's longest silence: ${silence} ms (over 1000, the machine stalled)`);
      // A sensor gap breaks it. It says so, and never shows it as good.
      await page.evaluate(() => { window.__pose = null; });
      await wait(page, 1300);
      await pose(page, [20, 52], 1000);
      await until(page, ".fi-notice p", /The line-up was lost. Do it again\?/);
      assert.notEqual(await stage(page), "found", "a lost line-up is still believed");
      await fits(page, `${name} lost`);
      await shot(page, `${name}-8-lost`);
      // "Not now", and "Back", end the question; it does not come straight back.
      for (const way of ["#fi-line", "#fi-close"]) {
        await tap(page, way === "#fi-line" ? "#fi-yes" : "#fi-line");
        await tap(page, way);
        await wait(page, 600);
        assert(!(await page.locator(".fi-notice").isVisible()), `${way} on the line-up, and it asks again: ${await page.locator(".fi-notice p").textContent()}`);
      }
      await tap(page, "#fi-line");
      await pose(page, [MOON[0] + 12, MOON[1]], 900);
      await tap(page, "#fi-main");
      assert.match(await text(page, ".fi-notice p"), /^Lined up/, "a plain line-up works at the first tap");
      await done(page);
    }
    {
      // Aimed at the feet there is nothing to be sure about: say what to do.
      const page = await finding({ size: [320, 568] }, [20, -60]);
      await tap(page, "#fi-line");
      await tap(page, "#fi-main");
      assert.match(await words(page), /points at the ground/);
      assert.equal(await text(page, "#fi-main"), "It is in the middle", "it asks whether the ground is the Moon");
      await fits(page, "aimed at the ground");
      await shot(page, "line-ground");
      await pose(page, MOON, 1200);
      await tap(page, "#fi-main");
      assert.match(await text(page, ".fi-notice p"), /^Lined up/);
      await done(page);
    }
    {
      // A choice of lights, and "Not now" for good.
      const page = await open({ at: DAWN, size: [320, 568] });
      await tap(page, "#fi-planet-Mars");
      await pose(page, [100, 20]);
      await tap(page, "#fi-line");
      const all = new Set([await page.locator(".fi-steps").textContent()]);
      assert.match(await text(page, "#fi-other"), /^Use .* instead$/);
      await fits(page, "a choice of lights");
      await shot(page, "line-choice");
      await redToo(page, "a choice of lights");
      for (let i = 0; i < 3; i++) { await tap(page, "#fi-other"); all.add(await page.locator(".fi-steps").textContent()); }
      assert.equal(all.size, 4, `three lights and Mars itself: ${[...all]}`);
      await tap(page, "#fi-line");
      assert(!(await page.locator(".fi-notice").isVisible()), "it asks again after Not now");
      await tap(page, "#fi-close");
      await tap(page, "#fi-planet-Jupiter");
      await wait(page, 400);
      assert(!(await page.locator(".fi-notice").isVisible()), "it asks again for the next thing");
      await done(page);
    }
    {
      // A compass that owns up to being poor: the arrow stays, the picture does not come.
      const page = await open({ sensor: "granted", size: [320, 568] });
      await page.evaluate(() => { window.__accuracy = 40; });
      await tap(page, "#fi-moon-Moon");
      assert(await page.evaluate(() => window.__askedInTap), "permission was not asked inside the tap");
      await pose(page, [MOON[0] - 32, MOON[1]], 1800);
      assert.equal(await text(page, ".fi-notice p"), "Your compass is unsure. Keep it from metal, or line it up.");
      assert.equal(await arrowShown(page), "1");
      await fits(page, "unsure");
      await shot(page, "unsure");
      // It can be answered, and then it leaves the glass alone.
      await tap(page, "#fi-no");
      await wait(page, 500);
      assert(!(await page.locator(".fi-notice").isVisible()), "the unsure card never leaves");
      assert.match(await text(page, ".fi-hint"), /unsure/, "and then nothing says that it is unsure");
      await fits(page, "unsure, answered");
      await shot(page, "unsure-answered");
      // "Not now" is for this visit only.
      await page.keyboard.press("Escape");
      await gone(page);
      await tap(page, "#findit-open");
      await tap(page, "#fi-moon-Moon");
      await pose(page, [MOON[0] - 32, MOON[1]], 1800);
      assert.match(await text(page, ".fi-notice p"), /^Your compass is unsure/, "a new visit never asks again");
      await tap(page, "#fi-no");
      await pose(page, MOON, 1200);
      assert.equal(await words(page), "Look around here");
      assert.match(await text(page, ".fi-hint"), /should be somewhere near here/, "unsure, and it claims to know");
      const bright = await page.locator(".fi-sky").evaluate((c) =>
        c.getContext("2d").getImageData(0, 0, c.width, c.height).data.reduce((n, v, i) => n + (i % 4 === 0 && v > 120 ? 1 : 0), 0));
      assert.equal(bright, 0, "an unsure compass still puts lights on the sky");
      await shot(page, "unsure-found");
      await redToo(page, "unsure and near");
      await tap(page, "#fi-line");
      await tap(page, "#fi-main");
      await wait(page, 700);
      assert.equal(await words(page), "Look here");
      await done(page);
    }
    say("line-up: too far, meant, carried, lost and done again; choices; unsure keeps the arrow and no picture");

    // ————— 3. the camera —————
    for (const size of SIZES) {
      const name = size.join("x");
      const page = await finding({ size }, [MOON[0] - 24, MOON[1]]);
      assert.equal(await page.evaluate(() => window.__camAsk === undefined), true, "the camera was asked for before the viewer asked");
      // Red from before the first frame, through the start, and after.
      await tap(page, "#fi-red");
      await page.evaluate(() => { window.__camGate = new Promise((r) => { window.__camGo = r; }); });
      await tap(page, "#fi-camera");
      assert.equal(await text(page, ".fi-notice p"), "The camera picture stays on this phone. It is not recorded.");
      await onlyRed(page, `${name} camera starting`);
      await page.evaluate(() => window.__camGo());
      for (let i = 0; i < 5; i++) await onlyRed(page, `${name} camera, moment ${i}`);
      await page.locator("#findit.cam").waitFor();
      await wait(page, 400);
      const lit = await onlyRed(page, `${name} camera on`);
      assert(lit > 0.15, `${name}: the camera picture is not there to be reddened (${lit})`);
      assert.equal(await page.evaluate(() => window.__camAsk.audio), false, "it asked for sound");
      await fits(page, `${name} camera`);
      await shot(page, `${name}-9-camera-red`);
      await tap(page, "#fi-red");
      await wait(page, 150);
      await shot(page, `${name}-9-camera`);
      await until(page, ".fi-notice p", /camera shows little/);
      await fits(page, `${name} camera in the dark`);
      await tap(page, "#fi-yes");
      assert.deepEqual(await page.evaluate(() => window.__tracks.map((t) => t.readyState)), ["ended"], "turned off, and still running");
      assert.equal(await page.locator("#fi-camera").getAttribute("aria-pressed"), "false");
      // Closed while it was still starting: a late yes must not turn it on.
      await page.evaluate(() => { window.__camGate = new Promise((r) => { window.__camGo = r; }); });
      await tap(page, "#fi-camera");
      assert(!(await page.locator(".fi-notice").isVisible()), "explained more than once");
      await page.keyboard.press("Escape");
      await gone(page);
      await page.evaluate(() => window.__camGo());
      await wait(page, 500);
      await stopped(page, `${name} closed while the camera started`);
      await done(page);
    }
    for (const [cam, line] of [["denied", /was not allowed/], ["missing", /No camera/]]) {
      const page = await finding({ cam, size: [320, 568] }, [MOON[0] - 24, MOON[1]]);
      await tap(page, "#fi-camera");
      await until(page, ".fi-notice p", line);
      assert.equal(await page.locator("#fi-camera").getAttribute("aria-pressed"), "false");
      assert.equal(await stage(page), "close", "a refused camera must cost nothing");
      await fits(page, `camera ${cam}`);
      await shot(page, `camera-${cam}`);
      await done(page);
    }
    say("camera: off until asked, explained once, only red in red light, ended every time, a refusal costs nothing");

    // ————— 4. no sensors —————
    for (const [sensor, title] of [["denied", /not allowed/], ["none", /No compass/], ["plain", /quiet/]]) {
      for (const size of [[320, 568], [844, 390]]) {
        const page = await open({ size, sensor });
        await tap(page, "#fi-moon-Moon");
        await until(page, ".fi-hint", title);
        assert.match(await words(page), /^Look south, high in the sky/, "the words are what is left, so they must be there");
        assert.equal(await arrowShown(page), "0", `${sensor}: an arrow with nothing behind it`);
        assert.match(await page.locator(".fi-status").textContent(), title);
        await fits(page, `sensor ${sensor}`);
        // The sky itself is there, not a black glass: most of it is lit, and it says which way.
        const lit = () => page.locator(".fi-sky").evaluate((c) => {
          const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
          let n = 0;
          for (let i = 2; i < d.length; i += 4) if (d[i] > 40) n++;
          return n / (d.length / 4);
        });
        assert(await lit() > 0.3, `${sensor}: no picture of the sky, ${await lit()}`);
        await shot(page, `sensor-${sensor}-${size[0]}`);
        await redToo(page, `sensor ${sensor}`);
        await tap(page, "#fi-main");
        // Found: it lights up, a verse is said, and the way on is to another.
        assert.equal(await words(page), "You found it.");
        assert.match(await text(page, ".fi-verse"), /He made the moon.*Psalm 104:19 · ESV/s);
        assert.equal(await text(page, "#fi-main"), "Find another");
        assert(await lit() > 0.3, `${sensor}: found, and no picture of it`);
        await fits(page, `found, ${sensor}`);
        await shot(page, `found-${sensor}-${size[0]}`);
        await redToo(page, `found, ${sensor}`);
        await tap(page, "#fi-main");
        assert.match(await text(page, ".fi-seen"), /You found/);
        // The caller's voice hears what the status line hears, the stop as well.
        await page.waitForFunction(() => /You found/.test(document.querySelector(".fi-status").textContent));
        await page.evaluate(() => window.__hidden(true));
        assert.equal(await page.locator(".fi-status").textContent(), "", "a hidden list goes on being read out");
        await page.evaluate(() => window.__hidden(false));
        await done(page);
      }
    }
    say("motion refused, no compass and silence each say so and keep the words");

    // ————— 5. every way out —————
    {
      const page = await finding({}, [MOON[0] - 24, MOON[1]]);
      const away = {
        hidden: () => page.evaluate(() => window.__hidden(true)),
        pagehide: () => page.evaluate(() => { window.dispatchEvent(new Event("pagehide")); }),
      };
      for (const [how, go] of Object.entries(away)) {
        await tap(page, "#fi-camera");
        await page.locator("#findit.cam").waitFor();
        await go();
        await stopped(page, how);
        await page.evaluate(() => window.__hidden(false));
        await wait(page, 300);
        await stopped(page, `${how}, and back`);
        assert.equal(await text(page, "#fi-main"), "Start again");
        await fits(page, how);
        await shot(page, `paused-${how}`);
        await tap(page, "#fi-main");
        await page.waitForFunction(() => window.__sensors.size > 0 && document.getElementById("findit").dataset.stage === "close");
      }
      await tap(page, "#fi-camera");
      await page.locator("#findit.cam").waitFor();
      await tap(page, "#fi-close");
      assert.equal(await text(page, "#fi-title"), "What would you like to find?", "Back goes to the list");
      assert.deepEqual(await page.evaluate(() => [document.querySelector(".fi-sky").width, document.querySelector(".fi-arrow").style.opacity]), [0, "0"], "the last hunt shows behind the list");
      assert(await page.evaluate(() => window.__tracks.every((t) => t.readyState === "ended")), "the camera runs behind the list");
      await page.keyboard.press("Escape");
      await gone(page);
      await stopped(page, "Escape");
      // And it opens again as new.
      await tap(page, "#findit-open");
      await tap(page, "#fi-moon-Moon");
      await page.waitForFunction(() => document.getElementById("findit").dataset.stage === "close");
      await done(page);
      say("a hidden page, pagehide, Back and Escape stop everything; coming back asks for a tap");
    }

    // ————— 6. by day, and a guessed place —————
    for (const size of SIZES) {
      const page = await finding({ at: DAY, size }, [DAY_MOON[0] + 24, DAY_MOON[1]]);
      assert.equal(await stage(page), "close");
      await shot(page, `day-${size[0]}-moon`);
      await pose(page, [SUN[0] - 18, SUN[1]], 1200);
      assert.equal(await text(page, ".fi-notice p"), "The Sun is close to here. Do not look at it.");
      assert.match(await page.locator(".fi-status").textContent(), /The Sun is close/);
      await fits(page, "the Sun");
      await shot(page, `day-${size[0]}-sun`);
      await redToo(page, "the Sun");
      await tap(page, "#fi-line");
      assert.equal(await text(page, ".fi-notice p"), "The Sun is close to here. Do not look at it.", "the warning stops while lining up");
      await fits(page, "the Sun, lining up");
      await pose(page, [SUN[0] - 45, SUN[1]], 1500);
      assert.equal(await text(page, ".fi-notice p"), "The Sun may be close to here. Do not look at it.", "a compass good to 10 degrees may be further out than that");
      await pose(page, [SUN[0] - 100, SUN[1]], 1800);
      assert(!(await page.locator(".fi-notice").isVisible()), "the warning does not go away");
      await done(page);
    }
    {
      const page = await open({ at: BARE_DAY, size: [320, 568] });
      assert.match(await text(page, ".fi-kind"), /Come back when it is dark/);
      assert.equal(await page.locator(".fi-thing").count(), 0);
      await fits(page, "nothing by day");
      await shot(page, "day-nothing");
      await done(page);
    }
    {
      // No choice made yet: a guess from the time zone, and it says so.
      const page = await open({ station: null, size: [320, 568] });
      assert.match(await text(page, ".fi-guess"), /We are guessing you are near New York/);
      await fits(page, "a guessed place");
      await page.locator("#fi-place").scrollIntoViewIfNeeded();
      await shot(page, "guessed");
      await tap(page, "#fi-place");
      await gone(page);
      await stopped(page, "gone to set a place");
      await done(page);
    }
    say("the Sun is warned about at every size; day and a guess are told kindly");

    }

    if (["find", "line"].includes(process.argv[4])) continue;
    // ————— 10. the glass, shared fairly —————
    const glass = (page) => page.evaluate(() => {
      const box = (e) => { const r = e.getBoundingClientRect(); return { s: e.textContent.trim().slice(0, 30), x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; };
      const lines = (e) => { const range = document.createRange(); range.selectNodeContents(e); return [...range.getClientRects()].map((r) => ({ s: e.textContent.trim().slice(0, 30), x0: r.left, y0: r.top, x1: r.right, y1: r.bottom })); };
      const arrow = document.querySelector(".fi-arrow"), dialog = document.getElementById("findit");
      const seen = window.__drawn();
      const kept = [...dialog.querySelectorAll(".fi-title, .fi-words, .fi-hint")].filter((e) => e.getClientRects().length > 0).flatMap(lines)
        .concat([...dialog.querySelectorAll(".fi-foot button, .fi-notice, #fi-close")].filter((e) => e.getClientRects().length > 0).map(box));
      // On its side the dark behind the buttons runs right across.
      if (innerWidth > innerHeight && innerHeight < 521) kept.push({ s: "the foot", x0: 0, x1: innerWidth, y0: innerHeight - 84, y1: innerHeight });
      if (arrow.style.opacity === "1") kept.push({ ...box(arrow.querySelector("path")), s: "the arrow" });
      const hit = [];
      for (const n of seen.boxes) for (const k of kept) if (n.x0 < k.x1 && k.x0 < n.x1 && n.y0 < k.y1 && k.y0 < n.y1) hit.push(`"${n.s}" (${[n.x0, n.y0, n.x1, n.y1].map(Math.round)}) under ${k.s} (${[k.x0, k.y0, k.x1, k.y1].map(Math.round)})`);
      const at = kept.at(-1).s === "the arrow" ? kept.at(-1) : null;
      return { hit, stage: dialog.dataset.stage, names: seen.boxes.map((b) => b.s), discs: seen.discs, arrow: at };
    });
    for (const size of SIZES) {
      const ways = [
        ["#fi-constellation-Cassiopeia", "Cassiopeia", {}], ["#fi-constellation-Cygnus", "The Northern Cross", {}],
        ["#fi-constellation-Taurus", "Taurus", {}], ["#fi-moon-Moon", "The Moon", { at: DAY }],
      ];
      let steps = 0;
      for (const [row, title, more] of ways) {
        const page = await finding({ size, watch: true, ...more }, [180, 30], row);
        let az = 180, alt = 30, named = 0;
        for (let i = 0; i < 80; i++) {
          await pose(page, [az, alt], 450);
          const g = await glass(page), w = await words(page);
          assert.deepEqual(g.hit, [], `${size.join("x")} ${title}, "${w}", az ${az} alt ${alt}`);
          if (g.names.includes(title)) named++;
          if (g.stage === "close") steps++;
          if (g.stage === "found") break;
          const by = /little/i.test(w) ? 4 : 15;
          if (/right/.test(w)) az += by; else if (/left/.test(w)) az -= by; else if (/higher|raise/i.test(w)) alt += by; else alt -= by;
        }
        assert.equal(await stage(page), "found", `${title} was not reached`);
        await wait(page, 1300);
        const g = await glass(page);
        assert.deepEqual(g.hit, [], `${size.join("x")} ${title}, found`);
        assert(g.names.includes(title), `${size.join("x")}: ${title} is found and not named on the sky (${g.names})`);
        assert(named > 0);
        await fits(page, `${size.join("x")} ${title} found`);
        await shot(page, `glass-${size[0]}-${title.replace(/ /g, "-")}`);
        await done(page);
      }
      assert(steps > 8, "the close approach was hardly seen");

      // Lined up on the Moon, then on to Saturn beside it: not on the Moon.
      const page = await open({ size });
      await page.evaluate(watchCanvas, 0);
      await tap(page, "#fi-planet-Saturn");
      await pose(page, MOON, 1500);
      assert.equal(await text(page, "#fi-main"), "I see Saturn");
      await tap(page, "#fi-line");
      // The first button under the cross is the one the steps mean.
      const tops = await page.evaluate(() => ["fi-main", "fi-other"].map((id) => document.getElementById(id).getBoundingClientRect()).map((r) => [r.top, r.left, r.width]));
      if (tops[1][2] > 0) assert(size[0] > size[1] ? tops[1][1] >= tops[0][1] - 1 : tops[0][0] < tops[1][0], "the other light's button comes first");
      await shot(page, `glass-${size[0]}-line`);
      await tap(page, "#fi-main");
      for (let i = 0; i < 6; i++) {
        await pose(page, [MOON[0] - i * 2, MOON[1] - i], 900);
        const g = await glass(page), moon = g.discs.filter((d) => d.r > 12.9 && d.r < 25)[0];
        assert.deepEqual(g.hit, [], `${size.join("x")}: beside the Moon`);
        if (i === 0) await shot(page, `glass-${size[0]}-beside-the-moon`);
        if (moon === undefined || g.arrow === null) continue;
        const [mx, my] = moon.at, a = g.arrow;
        assert(Math.hypot(Math.max(a.x0 - mx, 0, mx - a.x1), Math.max(a.y0 - my, 0, my - a.y1)) > moon.r - 1, `${size.join("x")}: the arrow stands on the Moon`);
      }
      await done(page);
    }
    {
      // A hand that sways: the hint at the ground's edge, and words for a thing aslant.
      const page = await finding({ size: [320, 568] }, [20, -10]);
      const count = (sel, attr, from, to, ms) => page.evaluate(async ([s, a, p, q, n]) => {
        const el = document.querySelector(s);
        const read = () => (a === "" ? el.textContent : String(el.classList.contains(a)));
        let was = read(), flips = 0;
        for (const end = performance.now() + n; performance.now() < end;) {
          const k = 0.5 + 0.5 * Math.sin(performance.now() / 320);
          window.__pose = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
          await new Promise((r) => setTimeout(r, 40));
          if (read() !== was) { was = read(); flips++; }
        }
        return flips;
      }, [sel, attr, from, to, ms]);
      assert(await count("#findit", "low", [20, -16.5], [20, -13.5], 5000) <= 1, "the hint flashes in a hand near the ground's edge");
      const aslant = [MOON[0] - 14 / Math.cos(MOON[1] * RAD), MOON[1] - 14];
      await pose(page, aslant, 1800);
      const swaps = await count(".fi-words", "", [aslant[0] - 2, aslant[1] + 1.5], [aslant[0] + 2, aslant[1] - 1.5], 5000);
      assert(swaps <= 1, `the words swapped ${swaps} times in a swaying hand`);
      await done(page);
    }
    for (const size of SIZES) {
      // Pale words over the brightest picture there can be.
      const page = await finding({ at: DAY, size, cam: "white" }, [DAY_MOON[0] + 24, DAY_MOON[1]]);
      await tap(page, "#fi-camera");
      await page.locator("#findit.cam").waitFor();
      await wait(page, 400);
      for (const where of ["finding", "lining up", "lining up in red"]) {
        if (where === "lining up") await tap(page, "#fi-line");
        if (where === "lining up in red") await tap(page, "#fi-red");
        await wait(page, 300);
        await shot(page, `veil-${size[0]}-${where.replace(/ /g, "-")}`);
        const inks = await page.evaluate(() => [".fi-title", ".fi-hint", ".fi-words", ".fi-steps li:last-child"].flatMap((s) => {
          const e = document.querySelector(s), range = document.createRange();
          if (e !== null) range.selectNodeContents(e);
          return e === null || e.getClientRects().length === 0 ? [] : [...range.getClientRects()].filter((r) => r.width > 4 && r.height > 4).map((r) => ({ s, color: getComputedStyle(e).color, x: r.left, y: r.top, w: r.width, h: r.height }));
        }));
        const hide = await page.addStyleTag({ content: ".fi-top *{color:transparent!important;border-color:transparent!important;text-decoration:none!important}.fi-top svg{visibility:hidden}" });
        const png = (await page.screenshot({ scale: "css" })).toString("base64");
        await hide.evaluate((e) => e.remove());
        const poor = await page.evaluate(async ([data, list]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const c = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }), ctx = c.getContext("2d");
          ctx.drawImage(image, 0, 0);
          const lum = (r, g, b) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
          return list.map((t) => {
            const d = ctx.getImageData(Math.max(0, t.x), Math.max(0, t.y), Math.max(1, t.w), Math.max(1, t.h)).data, ink = lum(...t.color.match(/[\d.]+/g).slice(0, 3).map(Number));
            let worst = Infinity;
            for (let i = 0; i < d.length; i += 4) { const l = lum(d[i], d[i + 1], d[i + 2]); worst = Math.min(worst, (Math.max(l, ink) + 0.05) / (Math.min(l, ink) + 0.05)); }
            return `${t.s} ${worst.toFixed(2)}`;
          }).filter((t) => Number(t.split(" ").at(-1)) < (4.5));
        }, [png, inks]);
        assert.deepEqual(poor, [], `${size.join("x")} ${where}: words fade into a white picture`);
      }
      await done(page);
    }
    say("the glass: every name clear of arrow, words and buttons; steady in a swaying hand; readable over white");

    // ————— 11. nothing taken for granted —————
    {
      const page = await open({ size: [320, 568] });
      await page.evaluate(() => { window.__android = true; window.__error = 40; });
      await page.evaluate(watchCanvas, 0);
      await tap(page, "#fi-moon-Moon");
      await pose(page, [MOON[0] - 40, MOON[1]], 1500);
      assert.equal(await words(page), "Look around here", "forty degrees out, and it says Look here");
      assert.deepEqual((await glass(page)).names, [], "names on the sky of a compass nobody vouches for");
      assert.match(await text(page, ".fi-notice p"), /^Line up on the Moon first\?/);
      await fits(page, "Android before a line-up");
      await shot(page, "android-unsure");
      await tap(page, "#fi-yes");
      await pose(page, MOON, 1200);
      await tap(page, "#fi-main");
      await wait(page, 900);
      assert.equal(await words(page), "Look here");
      assert((await glass(page)).names.includes("The Moon"), "lined up, and still no picture");
      await done(page);
    }
    for (const [error, accuracy, android] of [[45, 45, false], [-45, 10, false], [60, 0, true]]) {
      // Straight at the Sun, and the compass says otherwise.
      const page = await finding({ at: DAY, size: [320, 568] }, [DAY_MOON[0], DAY_MOON[1] + 40]);
      await page.evaluate(([e, a, d]) => { window.__error = e; window.__accuracy = a; window.__android = d; window.__pose = null; }, [error, accuracy, android]);
      await wait(page, 1300);
      await pose(page, SUN, 1800);
      assert.equal(await text(page, ".fi-notice p"), "The Sun may be close to here. Do not look at it.", `aimed at the Sun with the compass ${error} out`);
      await fits(page, "perhaps the Sun");
      await shot(page, `sun-perhaps-${error}`);
      await done(page);
    }
    {
      // The Moon is 54 up; a light at 10 is not the Moon, whoever says so.
      const page = await finding({ size: [320, 568] }, [MOON[0], 10]);
      await tap(page, "#fi-line");
      for (let i = 0; i < 2; i++) {
        await tap(page, "#fi-main");
        assert.match(await words(page), /much higher than where your phone points, so that is a different light/);
        assert.equal(await text(page, "#fi-main"), "It is in the middle", "it offers to believe it");
        assert.equal(await page.locator("#findit").getAttribute("data-screen"), "line");
        await wait(page, 800);
      }
      await fits(page, "a different light");
      await shot(page, "line-different-light");
      await done(page);
    }
    for (const [at, light] of [[DARK, /^Put the Moon in/], ["2026-12-04T00:37:00.000Z", /^Put (the star \w+|Jupiter|Venus) in/]]) {
      // The middle of a figure is no light, so it is never one of the choices.
      const page = await finding({ at, size: [320, 568] }, [20, 30], "#fi-constellation-Cassiopeia");
      await tap(page, "#fi-line");
      for (let i = 0; i < 5; i++) {
        const line = await page.locator(".fi-steps").textContent();
        assert.match(line, light);
        assert.doesNotMatch(line, /Cassiopeia/);
        if (await page.locator("#fi-other").isVisible()) await tap(page, "#fi-other");
      }
      await fits(page, "lights for Cassiopeia");
      await shot(page, `line-stars-${at.slice(8, 10)}`);
      await done(page);
    }
    {
      // The sensors fall silent under a camera that is on.
      const page = await finding({ size: [320, 568] }, [MOON[0] - 24, MOON[1]]);
      await tap(page, "#fi-camera");
      await page.locator("#findit.cam").waitFor();
      await page.evaluate(() => { window.__pose = null; });
      await until(page, ".fi-hint", /quiet/);
      await fits(page, "silent, with the camera on");
      await shot(page, "camera-silent");
      await tap(page, "#fi-camera");
      assert.deepEqual(await page.evaluate(() => window.__tracks.map((t) => t.readyState)), ["ended"], "it cannot be turned off");
      assert(!(await page.locator("#fi-camera").isVisible()), "with nothing to lie behind, the camera is not offered");
      await done(page);
    }
    {
      // Lost within a second of the line-up: the good news goes at once.
      const page = await finding({ size: [320, 568] }, MOON);
      await tap(page, "#fi-line");
      await tap(page, "#fi-main");
      assert.match(await text(page, ".fi-notice p"), /^Lined up/);
      await page.evaluate(() => { window.__pose = null; });
      await wait(page, 1300);
      await pose(page, MOON, 700);
      assert.equal(await text(page, ".fi-notice p"), "The line-up was lost. Do it again?");
      await done(page);
    }
    say("nothing taken for granted: Android, the Sun, the wrong height, shapes, a silent camera, a lost line-up");
    if (process.argv[4] === "fair") continue;

    await late();

  } finally {
    await browser.close();
  }
}
console.log("findit: all good");
