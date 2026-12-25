/**
 * Stars, Planets and More, in the front door's voice: what can be seen
 * tonight, said in sentences, each with a picture and a way to find it. The
 * full lists and their figures are one tap on, for whoever wants every one.
 */
import { PLANET_PHOTOS } from "../ui/photos";
import { STAR_TINT, THEME, WINDOW } from "../ui/theme";
import { place } from "../ui/window";
import { fmt12, unbroken } from "./clock12";
import { eyepiece } from "./eyepiece";
import { foundWords, loadFound, MESSIER } from "./messier";
import { drawMoon } from "./experience";
import type { FindIt, SkyFigure, SkyStar } from "./findit-contract";
import { findSky } from "./findsky";
import { invite } from "./invite";
import type { Station } from "./location";
import { planetLines } from "./planetlines";
import { countWords, dayWords, forgetNights, listWords, loadNights } from "./nights";
import { skyTime, type SkyTime } from "./telescope";
import type { SkyDirection, SkyTarget } from "./tonight-contract";

export type PageName = "stars" | "planets" | "more";
export interface PagesHost {
  station(): Station;
  placeName(): string;
  guessed(): boolean;
  choosePlace(): void;
  readonly findIt: FindIt;
  full(which: "day4" | "constellations" | "planets"): void;
  /** The Messier list, a screen of its own over this one. */
  messier(): void;
  keepsake(): void;
}
export interface Pages {
  show(which: PageName): void;
  hide(): void;
  refresh(): void;
}

const MINUTE = 60_000;
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The Big Dipper, the figure most people already know: degrees across and up from
 * its middle, by the true places of its seven stars. Always the same picture, for
 * what is up tonight changes. */
const DIPPER: SkyFigure = (() => {
  const at = ([azimuthDeg, altitudeDeg]: readonly [number, number]) => ({ azimuthDeg, altitudeDeg });
  const bowl = [[1.2, 1.5], [4.2, -1.8], [11.5, 0.9], [11.3, 6.2], [1.2, 1.5]] as const, handle = [[-11.7, -6.2], [-8.4, -0.6], [-4.2, 0.5], [1.2, 1.5]] as const;
  return { name: "Big Dipper", title: "The Big Dipper", lines: [handle.map(at), bowl.map(at)] };
})();
/** A figure as it will hang in the sky, to fit a small square. */
function drawFigure(canvas: HTMLCanvasElement, f: SkyFigure, dpr: number): void {
  const ctx = canvas.getContext("2d"), n = canvas.width;
  if (ctx === null) return;
  const all = f.lines.flat(), rad = Math.PI / 180;
  const mid = all.reduce((s, d) => s + d.altitudeDeg, 0) / all.length;
  const from = all[0]!.azimuthDeg;
  const put = (d: { azimuthDeg: number; altitudeDeg: number }): readonly [number, number] =>
    [((((d.azimuthDeg - from) % 360) + 540) % 360 - 180) * Math.cos(mid * rad), -d.altitudeDeg];
  const pts = all.map(put), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = (n - 22 * dpr) / Math.max(x1 - x0, y1 - y0, 6);
  const at = (d: { azimuthDeg: number; altitudeDeg: number }): readonly [number, number] => {
    const [x, y] = put(d);
    return [n / 2 + (x - (x0 + x1) / 2) * k, n / 2 + (y - (y0 + y1) / 2) * k];
  };
  ctx.strokeStyle = WINDOW.chosen;
  ctx.lineWidth = 1.6 * dpr;
  ctx.beginPath();
  for (const l of f.lines) l.forEach((d, i) => (i === 0 ? ctx.moveTo(...at(d)) : ctx.lineTo(...at(d))));
  ctx.stroke();
  ctx.fillStyle = WINDOW.star;
  for (const d of all) { ctx.beginPath(); ctx.arc(...at(d), 2.5 * dpr, 0, 7); ctx.fill(); }
}

/** A thing among its own stars, as it hangs in the sky at that moment, to fill a card. */
function drawPatch(canvas: HTMLCanvasElement, aim: SkyDirection, f: SkyFigure | null, stars: readonly SkyStar[], dpr: number): void {
  const ctx = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
  if (ctx === null) return;
  const flat = { width: 0, height: 0, groundY: 100 }, gaze = { azimuthDeg: aim.azimuthDeg, pitchDeg: aim.altitudeDeg };
  const at = (d: SkyDirection) => place(d, gaze, flat);
  const pts = (f?.lines.flat() ?? [aim]).map(at).filter((p) => p !== null);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = 20 * dpr;
  // Never closer than about fifteen degrees, or a small thing would be lost among nothing.
  const k = Math.min((w - pad * 2) / Math.max(x1 - x0, 20), (h - pad * 2) / Math.max(y1 - y0, 20));
  const on = (d: SkyDirection): readonly [number, number] | null => {
    const p = at(d);
    return p === null ? null : [w / 2 + (p.x - (x0 + x1) / 2) * k, h / 2 + (p.y - (y0 + y1) / 2) * k];
  };
  ctx.strokeStyle = WINDOW.chosen;
  ctx.lineWidth = 1.8 * dpr;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  for (const l of f?.lines ?? []) l.forEach((d, i) => { const p = on(d); if (p !== null) { if (i === 0) ctx.moveTo(...p); else ctx.lineTo(...p); } });
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (const s of stars) {
    const p = on(s.direction);
    if (p === null || p[0] < 0 || p[0] > w || p[1] < 0 || p[1] > h) continue;
    const r = Math.min(4.6, Math.max(1.1, 3.9 - 0.72 * s.mag)) * dpr;
    ctx.fillStyle = STAR_TINT[s.name] ?? (s.mag < 2 ? WINDOW.star : WINDOW.faint);
    if (s.mag < 2.2) { ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.arc(...p, r * 2.5, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.beginPath(); ctx.arc(...p, r, 0, 7); ctx.fill();
  }
}

export function mountPages(doc: Document, host: PagesHost): Pages {
  const win = doc.defaultView as Window & typeof globalThis;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "", id = ""): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = unbroken(text);
    if (id) e.id = id;
    return e;
  };
  const button = (id: string, cls: string, text: string, press: () => void): HTMLButtonElement => {
    const b = make("button", cls, text, id);
    b.type = "button";
    b.addEventListener("click", press);
    return b;
  };
  /** A way into another part of the app: its picture, its name, and what is there. */
  const door = (id: string, picture: Node, name: string, what: string, press: () => void, cls = ""): HTMLButtonElement => {
    const b = button(id, `pg-door ${cls}`.trim(), "", press);
    const words = make("span", "pg-words");
    words.append(make("b", "", name), make("span", "", what));
    b.append(picture, words);
    return b;
  };
  const icon = (d: string): SVGSVGElement => {
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg"), path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "pg-icon");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", d);
    svg.append(path);
    return svg;
  };
  const root = make("section", "", "", "page");
  root.hidden = true;
  root.setAttribute("aria-labelledby", "pg-title");
  const inner = make("div", "pg-in");
  root.append(inner);
  doc.getElementById("bar")!.before(root);
  const sky = findSky();
  let which: PageName | null = null, made = "";
  const dpr = Math.min(win.devicePixelRatio || 1, 3);

  const head = (title: string, line: string): readonly Node[] => {
    const h = make("h2", "", title, "pg-title");
    h.tabIndex = -1;
    return [h, ...(line ? [make("p", "pg-line", line)] : [])];
  };
  const square = (): HTMLCanvasElement => {
    const c = make("canvas", "pg-pic");
    c.width = c.height = Math.round(96 * dpr);
    c.setAttribute("aria-hidden", "true");
    return c;
  };
  const row = (picture: Node, name: string, where: string, more: string, target: SkyTarget | null, quiet = false, when?: number): HTMLElement => {
    const li = make("li", quiet ? "pg-row pg-quiet" : "pg-row");
    const words = make("div");
    words.append(make("h3", "", name), make("p", "pg-where", where), ...(more ? [make("p", "", more)] : []));
    if (target !== null) {
      const b = button("", "pg-show", "Show me where", () => host.findIt.open({ target, ...(when === undefined ? {} : { when }) }));
      b.setAttribute("aria-label", `Show me where ${name.replace(/^The /, "the ")} is`);
      words.append(b);
    }
    li.append(picture, words);
    return li;
  };
  /** Whose sky, and when. A guess is said to be one. */
  const over = (t: SkyTime): string => {
    const name = host.placeName();
    const place = name === "" ? "" : host.guessed() ? ` near ${name}` : /^\d/.test(name) ? ` ${name}` : ` over ${name}`;
    return t.state === "dark" ? `Up right now${place}.` : t.state === "waiting" ? `What you can see at ${fmt12(t.viewAt)}${place}.` : "It does not get dark here tonight.";
  };

  function stars(now: number): readonly Node[] {
    const s = host.station(), t = skyTime(now, s);
    const things = t.state === "none" ? [] : sky.moment(t.viewAt, s).things.filter((x) => x.target.kind === "constellation");
    const ul = make("ul", "pg-skies");
    for (const x of things) {
      const c = make("canvas");
      c.width = Math.round(176 * dpr);
      c.height = Math.round(132 * dpr);
      c.setAttribute("aria-hidden", "true");
      drawPatch(c, x.direction, sky.figure(x.target.name, t.viewAt, s), sky.behind(t.viewAt, s).stars, dpr);
      const li = make("li"), words = make("span", "pg-words");
      // What to look for is on the screen it opens, beside the sky itself.
      const b = button("", "pg-door pg-sky", "", () => host.findIt.open({ target: x.target, ...(t.state === "dark" ? {} : { when: t.viewAt }) }));
      b.dataset["is"] = x.target.name; // where it stands is in its words, and that changes
      words.append(make("b", "", x.title), make("span", "", x.where));
      b.append(c, words);
      li.append(b);
      ul.append(li);
    }
    const dipper = square();
    drawFigure(dipper, DIPPER, dpr);
    const doors = make("div", "pg-doors");
    doors.append(
      door("pg-messier", eyepiece(doc, MESSIER[44]!, true), "Star clusters and galaxies", foundWords(loadFound().size), () => host.messier()),
      door("pg-all", dipper, "All the constellations", "88 to know", () => host.full("constellations")));
    // What is always there comes first and in reach; tonight's list is as long as the sky makes it.
    return [...head("Stars tonight", ""), doors, make("p", "pg-line", `${over(t)}${things.length > 0 ? " Touch one to see where." : ""}`), ul,
      ...(things.length === 0 && t.state !== "none" ? [make("p", "", "Nothing easy to find is up just then. Look again in an hour or two.")] : [])];
  }

  function planets(now: number): readonly Node[] {
    const s = host.station(), t = skyTime(now, s);
    const ul = make("ul", "pg-list");
    for (const p of planetLines(t, s)) {
      let pic: Node;
      if (p.name === "Moon") {
        const c = square(), ctx = c.getContext("2d");
        if (ctx !== null) drawMoon(ctx, c.width / 2, c.width / 2, c.width * 0.42, THEME.moonlight, sky.light(t.viewAt, s).moon);
        pic = c;
      } else {
        const photo = PLANET_PHOTOS.get(p.name)!, img = make("img", "pg-pic");
        img.src = photo.src;
        img.alt = "";
        img.loading = "lazy";
        pic = img;
      }
      const kind = p.name === "Moon" ? "moon" as const : "planet" as const;
      const thing = p.state === "up" ? sky.thing({ kind, name: p.name }, t.viewAt, s) : null;
      ul.append(row(pic, p.name === "Moon" ? "The Moon" : p.name, p.words, thing?.lookFor ?? "", thing?.target ?? null, p.state === "away", t.state === "dark" ? undefined : t.viewAt));
    }
    return [...head("Moon and planets", ""),
      door("pg-all", icon("M2.500 18.500h19M4.500 15a7.500 7.500 0 0 1 15 0M12 7.500v.01M12 3.500v1M5.200 6.200l.7.7M18.800 6.200l-.7.7"), "Rise and set times", "When each one comes up and goes down", () => host.full("planets"), "pg-wide"),
      make("p", "pg-line", over(t)), ul,
      make("p", "pg-small", "The planet pictures were taken by NASA spacecraft. To your eye each one is a bright, steady light.")];
  }

  function more(): readonly Node[] {
    const said = make("p", "pg-said", "", "pg-said");
    said.setAttribute("role", "status");
    const acts = make("div", "pg-acts");
    acts.append(
      door("pg-invite", icon("M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.3-4 3-6.300 6.500-6.300s6.200 2.300 6.500 6.300M18.500 8v6M15.500 11h6"), "Invite someone to look up", "Send them a link", () => { void invite(win).then((w) => { said.textContent = w; }); }, "pg-wide pg-gold"), said,
      door("pg-clock", icon("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2"), "Sky clock", "Sun, Moon and planets around one dial", () => host.full("day4"), "pg-wide"),
      door("pg-keepsake", icon("M4 5h16v14H4zM4 16l4.500-4 3.500 3 3-2.500 5 4M15.500 8.500v.01"), "Picture of a special night", "The sky on a birthday or a wedding", () => host.keepsake(), "pg-wide"),
      door("pg-place", icon("M12 21s6.500-6.200 6.500-11a6.500 6.500 0 0 0-13 0c0 4.800 6.500 11 6.500 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"), "Change my place", host.placeName() === "" ? "Not set yet" : `${host.guessed() ? "Our guess" : "Now"}: ${host.placeName()}`, () => host.choosePlace(), "pg-wide"));
    const nights = loadNights();
    const kept = make("section");
    kept.append(make("h3", "", "Nights you looked up"));
    if (nights.length === 0) kept.append(make("p", "", "None yet. At the end of Begin tonight, press “We saw it” and the night is kept here."));
    else {
      const ul = make("ul", "pg-nights");
      for (const n of [...nights].reverse().slice(0, 30)) {
        const li = make("li");
        li.append(make("b", "", dayWords(n.day)), make("span", "", capital(listWords(n.seen))));
        ul.append(li);
      }
      kept.append(make("p", "", countWords(nights.length)), ul);
      let sure = false;
      const forget = button("pg-forget", "pg-show", "Forget these nights", () => {
        if (!sure) { sure = true; forget.textContent = "Tap again to forget them all"; return; }
        forgetNights();
        made = "";
        refresh();
        doc.getElementById("pg-title")?.focus({ preventScroll: true });
      });
      kept.append(forget);
    }
    const about = make("section");
    about.append(make("h3", "", "About"),
      make("p", "", "Day4 Observatory shows the real sky over the place you are, and helps you go out and find what is in it. It is named for the fourth day of creation, when God made the sun, the moon and the stars."),
      make("p", "", "It is free. There is nothing to sign up for, and there are no ads."));
    const site = make("p", "", "It comes from Day4 Astronomy: ");
    const a = make("a", "", "day4.org");
    a.href = "https://day4.org/";
    a.rel = "noopener";
    site.append(a);
    about.append(site);
    const priv = make("section");
    priv.append(make("h3", "", "Your privacy"),
      make("p", "", "Your place, your telescope, what you find and the nights you keep stay on this device. We do not receive them."),
      make("p", "", "The camera picture is only shown to you. It is never saved or sent."),
      make("p", "", "Like any website, the companies that deliver this page and its lettering, GitHub and Google Fonts, can see that it was opened."));
    return [...head("More", ""), acts, kept, about, priv];
  }

  function refresh(): void {
    if (which === null) return;
    const now = Date.now(), s = host.station();
    const key = [which, s.lat, s.lon, host.placeName(), host.guessed(), which === "stars" ? loadFound().size : 0, which === "more" ? "" : Math.floor(now / (5 * MINUTE))].join("|");
    if (key === made) return;
    const fresh = !made.startsWith(`${which}|`);
    // A finger that is down keeps its button; the next tick will do.
    if (!fresh && inner.querySelector("button:active") !== null) return;
    made = key;
    const y = root.scrollTop;
    const nameOf = (e: Element | null): string => e?.getAttribute("data-is") ?? e?.getAttribute("aria-label") ?? e?.textContent ?? "";
    const held = !fresh && inner.contains(doc.activeElement) ? doc.activeElement : null;
    inner.replaceChildren(...(which === "stars" ? stars(now) : which === "planets" ? planets(now) : more()));
    if (held !== null) {
      // The keyboard stays on the same thing, or at the top if that has set.
      const again = [...inner.querySelectorAll<HTMLElement>("button,a,[tabindex]")].find((e) => e.tagName === held.tagName && nameOf(e) === nameOf(held));
      (again ?? doc.getElementById("pg-title"))?.focus({ preventScroll: true });
    }
    root.scrollTop = fresh ? 0 : y;
  }
  void sky.load().then(() => { if (which !== null && which !== "more") { made = `${which}|`; refresh(); } });

  return {
    show(to) {
      which = to;
      made = "";
      root.hidden = false;
      doc.documentElement.dataset["page"] = "";
      refresh();
      doc.getElementById("pg-title")?.focus({ preventScroll: true });
    },
    hide() {
      which = null;
      root.hidden = true;
      delete doc.documentElement.dataset["page"];
    },
    refresh,
  };
}
