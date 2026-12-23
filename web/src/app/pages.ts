/**
 * Stars, Planets and More, in the front door's voice: what can be seen
 * tonight, said in sentences, each with a picture and a way to find it. The
 * full lists and their figures are one tap on, for whoever wants every one.
 */
import { nightAround, riseWithinDay, setWithinDay, type Wanderer } from "../engine/nightsky";
import { aimAtWanderer } from "../engine/telescope";
import { frame } from "../engine/frame";
import { PLANET_PHOTOS } from "../ui/photos";
import { THEME, WINDOW } from "../ui/theme";
import { fmt12, unbroken } from "./clock12";
import { DARK_ENOUGH_ALTITUDE_DEG } from "./constellations";
import { drawMoon } from "./experience";
import type { FindIt, SkyFigure } from "./findit-contract";
import { findSky } from "./findsky";
import { invite } from "./invite";
import type { Station } from "./location";
import { countWords, dayWords, forgetNights, listWords, loadNights } from "./nights";
import { skyTime, whereLine, type SkyTime } from "./telescope";
import { windWord } from "./signs";
import type { SkyTarget } from "./tonight-contract";

export type PageName = "stars" | "planets" | "more";
export interface PagesHost {
  station(): Station;
  placeName(): string;
  guessed(): boolean;
  choosePlace(): void;
  readonly findIt: FindIt;
  full(which: "constellations" | "planets"): void;
  keepsake(): void;
  telescope(): void;
}
export interface Pages {
  show(which: PageName): void;
  hide(): void;
  refresh(): void;
}

const MINUTE = 60_000;
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const UP_DEG = 8;

export interface PlanetLine {
  readonly name: Wanderer;
  readonly state: "up" | "later" | "away";
  readonly words: string;
}
/** Every bright wanderer, and the plain truth about it tonight. */
export function planetLines(sky: SkyTime, { lat, lon }: Station): readonly PlanetLine[] {
  const night = sky.state === "none" ? null : nightAround(sky.viewAt, lat, lon, DARK_ENOUGH_ALTITUDE_DEG);
  const end = night?.until ?? sky.viewAt + 24 * 60 * MINUTE;
  const lines = (["Moon", "Venus", "Jupiter", "Saturn", "Mars", "Mercury"] as const).map((name): PlanetLine => {
    if (night === null) return { name, state: "away", words: "It does not get dark tonight." };
    const now = aimAtWanderer(name, sky.viewAt, lat, lon);
    if (now.altitudeDeg >= UP_DEG) {
      const set = setWithinDay(name, sky.viewAt, lat, lon);
      return { name, state: "up", words: `${whereLine(now)}. ${set === null || set >= end ? "Up all night." : `Goes down at ${fmt12(set)}.`}` };
    }
    // When it climbs clear of the roofs, whether it has risen already or not.
    let clear = sky.viewAt;
    let then = now;
    while (clear < end && then.altitudeDeg < UP_DEG) then = aimAtWanderer(name, clear += 10 * MINUTE, lat, lon);
    if (clear < end) {
      const wind = windWord(then.azimuthDeg);
      const rise = now.altitudeDeg > 0 ? null : riseWithinDay(name, sky.viewAt, lat, lon);
      return { name, state: "later", words: rise === null || rise > clear
        ? `Still low. Look ${wind} from about ${fmt12(clear)}.` : `Comes up in the ${wind} at ${fmt12(rise)}.` };
    }
    return { name, state: "away", words: "Not up in the dark tonight." };
  });
  const rank = { up: 0, later: 1, away: 2 } as const;
  return lines.sort((a, b) => rank[a.state] - rank[b.state]);
}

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
  const row = (picture: Node, name: string, where: string, more: string, target: SkyTarget | null, quiet = false): HTMLElement => {
    const li = make("li", quiet ? "pg-row pg-quiet" : "pg-row");
    const words = make("div");
    words.append(make("h3", "", name), make("p", "pg-where", where), ...(more ? [make("p", "", more)] : []));
    if (target !== null) {
      const b = button("", "pg-show", "Show me where", () => host.findIt.open({ target }));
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
    const ul = make("ul", "pg-list");
    for (const x of things) {
      const c = square(), f = sky.figure(x.target.name, t.viewAt, s);
      if (f !== null) drawFigure(c, f, dpr);
      ul.append(row(c, x.title, `${x.where}.`, x.lookFor, t.state === "dark" ? x.target : null));
    }
    return [...head("Stars tonight", over(t)), ul,
      ...(things.length === 0 && t.state !== "none" ? [make("p", "", "Nothing easy to find is up just then. Look again in an hour or two.")] : []),
      button("pg-all", "pg-more", "See all 88 constellations", () => host.full("constellations"))];
  }

  function planets(now: number): readonly Node[] {
    const s = host.station(), t = skyTime(now, s);
    const ul = make("ul", "pg-list");
    for (const p of planetLines(t, s)) {
      let pic: Node;
      if (p.name === "Moon") {
        const c = square(), ctx = c.getContext("2d");
        const phase = frame(t.viewAt, s.lat, s.lon).moon;
        if (ctx !== null) drawMoon(ctx, c.width / 2, c.width / 2, c.width * 0.42, THEME.moonlight, phase);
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
      ul.append(row(pic, p.name === "Moon" ? "The Moon" : p.name, p.words, thing?.lookFor ?? "", thing !== null && t.state === "dark" ? thing.target : null, p.state === "away"));
    }
    return [...head("Moon and planets", over(t)), ul,
      make("p", "pg-small", "The planet pictures were taken by NASA spacecraft. To your eye each one is a bright, steady light."),
      button("pg-all", "pg-more", "See rise and set times", () => host.full("planets"))];
  }

  function more(): readonly Node[] {
    const said = make("p", "pg-said", "", "pg-said");
    said.setAttribute("role", "status");
    const acts = make("div", "pg-acts");
    acts.append(
      button("pg-invite", "pg-more pg-gold", "Invite someone to look up", () => { void invite(win).then((w) => { said.textContent = w; }); }), said,
      button("pg-scope", "pg-more", "Set up my telescope", () => host.telescope()),
      button("pg-keepsake", "pg-more", "Make a picture of a special night", () => host.keepsake()),
      button("pg-place", "pg-more", "Change my place", () => host.choosePlace()));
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
      make("p", "", "Your place, your telescope and the nights you keep stay on this device. We do not receive them."),
      make("p", "", "The camera picture is only shown to you. It is never saved or sent."),
      make("p", "", "Like any website, the companies that deliver this page and its lettering, GitHub and Google Fonts, can see that it was opened."));
    return [...head("More", ""), acts, kept, about, priv];
  }

  function refresh(): void {
    if (which === null) return;
    const now = Date.now(), s = host.station();
    const key = [which, s.lat, s.lon, host.placeName(), host.guessed(), which === "more" ? "" : Math.floor(now / (5 * MINUTE))].join("|");
    if (key === made) return;
    const fresh = !made.startsWith(`${which}|`);
    // A finger that is down keeps its button; the next tick will do.
    if (!fresh && inner.querySelector("button:active") !== null) return;
    made = key;
    const y = root.scrollTop;
    const nameOf = (e: Element | null): string => e?.getAttribute("aria-label") ?? e?.textContent ?? "";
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
