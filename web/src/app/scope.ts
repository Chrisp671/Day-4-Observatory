/**
 * SET UP MY TELESCOPE, the screen: two questions once, then one step at a time.
 *
 * Made for cold hands in the dark. It opens in red light when it is dark, keeps
 * the phone awake while it is up, and says one thing on each page. The numbers
 * and words come from app/telescope.ts; Find it does the pointing.
 *
 * Only the two answers are remembered, on this device. Nothing is sent.
 */
import { awake } from "./awake";
import { fmt12 } from "./clock12";
import type { FindIt } from "./findit-contract";
import type { Station } from "./location";
import type { MessierList } from "./messierlist";
import {
  alignStars, circlesLine, clockWords, firstLooks, numbersLine, poleFacts, skyTime, stepsFor, typedRows, whereLine,
  type ScopeKind, type ScopeStep, type SkyTime,
} from "./telescope";
import type { SkyTarget } from "./tonight-contract";

export interface ScopeHost {
  station(): Station;
  /** "" while no place is known. */
  placeName(): string;
  guessed(): boolean;
  /** Off to choose a place, and back to this screen when one is kept. */
  chooseLocation(): void;
  readonly findIt: FindIt;
  readonly messier: MessierList;
}
export interface Scope {
  open(): void;
  close(): void;
}

const KEY = "day4.scope";
export interface Answers {
  readonly kind: ScopeKind;
  readonly equatorial: boolean;
}
export function readAnswers(raw: string | null): Answers | null {
  const m = /^(computer|hand)\|(tilts|flat)$/.exec(raw ?? "");
  return m === null ? null : { kind: m[1] as ScopeKind, equatorial: m[2] === "tilts" };
}

const NS = "http://www.w3.org/2000/svg";
const SUN_WORDS = "The Sun is up. Never point a telescope anywhere near it. One look can blind you for life.";

type Pole = Pick<ReturnType<typeof poleFacts>, "north" | "tilt" | "star">;
/** Nobody is sent to a star that is behind the roofs, or that no dark will show. */
export const poleUsable = (p: Pole, state: SkyTime["state"]): boolean => p.tilt >= 10 && state !== "none";
/** The last step of aiming the mount: the star, or what will do in its place. */
export const poleStep = (p: Pole, state: SkyTime["state"]): string =>
  state === "none" ? `It does not get dark here tonight, so ${p.star} will not show. The tilt scale and a compass will do.`
    : !poleUsable(p, state) ? `The ${p.north ? "North" : "South"} Star is too low to use from here. The tilt scale and a compass will do.`
      : p.north ? "Look along the mount and move its base, not the tube, until you see Polaris, the North Star."
        : "Look through the polar scope and find Sigma Octantis. It is faint, so take your time.";

export function mountScope(doc: Document, host: ScopeHost): Scope {
  const win = doc.defaultView as Window & typeof globalThis;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    if (cls !== "") e.className = cls;
    if (text !== "") e.textContent = text;
    return e;
  };
  const button = (id: string, cls: string, text: string, press: () => void): HTMLButtonElement => {
    const b = el("button", cls, text);
    b.type = "button";
    b.id = id;
    b.addEventListener("click", press);
    return b;
  };

  // Find it's own dress: its type, its sizes and its red light (findit.css).
  const dialog = el("dialog", "fi sc");
  dialog.id = "scope";
  dialog.dataset["screen"] = "list";
  dialog.setAttribute("aria-labelledby", "sc-title");
  const title = el("h2", "fi-title");
  title.id = "sc-title";
  title.tabIndex = -1;
  const count = el("p", "sc-count");
  const redder = button("sc-red", "fi-plain fi-toggle", "Red light", () => setRed(!red));
  const head = el("div", "fi-head");
  head.append(redder, button("sc-close", "fi-plain", "Close", () => dialog.close()));
  const top = el("div", "fi-top");
  top.append(head, count, title);
  const body = el("div", "fi-body");
  const back = button("sc-back", "fi-quiet", "Back", () => move(-1));
  const next = button("sc-next", "fi-go", "Next", () => move(1));
  const foot = el("div", "fi-foot sc-foot");
  foot.append(back, next);
  dialog.append(top, body, foot);
  doc.body.append(dialog);

  let red = false;
  let answers: Answers | null = null;
  let kind: ScopeKind | null = null;
  let at: ScopeStep | "kind" | "mount" = "kind";
  let placeOk = false;
  let hidden: ReadonlySet<string> = new Set();
  let inScope = true;
  let made = "";
  let clock = 0;
  const locks = win.navigator.wakeLock;
  const lamp = locks?.request ? awake(() => locks.request("screen"), () => {}, () => doc.hidden) : null;

  function setRed(on: boolean): void {
    red = on;
    dialog.classList.toggle("red", on);
    redder.setAttribute("aria-pressed", String(on));
  }

  const steps = (): readonly ScopeStep[] => (answers === null ? [] : stepsFor(answers.kind, answers.equatorial));

  function go(to: typeof at): void {
    at = to;
    made = "";
    render();
    body.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  function move(by: 1 | -1): void {
    if (at === "mount") return go("kind");
    const all = steps(), i = all.indexOf(at as ScopeStep) + by;
    if (i < 0) return go("kind");
    if (i >= all.length) return dialog.close();
    go(all[i]!);
  }
  function settle(equatorial: boolean): void {
    answers = { kind: kind ?? "hand", equatorial };
    try { win.localStorage.setItem(KEY, `${answers.kind}|${equatorial ? "tilts" : "flat"}`); } catch { /* Asked again next time. */ }
    go(steps()[0]!);
  }

  const show = (id: string, target: SkyTarget, name: string): HTMLButtonElement => {
    const b = button(id, "fi-quiet", "Show me where", () =>
      host.findIt.open({ target, red, plain: true, onDone: (r) => { setRed(r.red); queueMicrotask(() => doc.getElementById(id)?.focus()); } }));
    b.setAttribute("aria-label", `Show me where ${name} is`);
    return b;
  };
  const choice = (id: string, name: string, more: string, on: boolean, press: () => void): HTMLButtonElement => {
    const b = button(id, "fi-thing", "", press);
    if (on) b.setAttribute("aria-current", "true");
    b.append(el("span", "fi-name", name), el("span", "fi-look", more));
    return b;
  };
  const list = (cls: string, items: readonly (Node | string)[], tag: "ul" | "ol" = "ul"): HTMLElement => {
    const l = el(tag, cls);
    for (const i of items) { const li = el("li"); li.append(i); l.append(li); }
    return l;
  };

  /** The rim of a polar scope, and the one dot that matters. */
  function poleDrawing(cwDeg: number, name: string): SVGSVGElement {
    const svg = doc.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "-120 -120 240 240");
    svg.setAttribute("class", "sc-pole");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${name} at ${clockWords(cwDeg)} on the circle`);
    const add = (tag: string, attrs: Readonly<Record<string, string | number>>, text = ""): void => {
      const s = doc.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, String(v));
      s.textContent = text;
      svg.append(s);
    };
    const on = (deg: number, r: number): readonly [number, number] => [Math.sin(deg * Math.PI / 180) * r, -Math.cos(deg * Math.PI / 180) * r];
    add("circle", { r: 78, class: "ring" });
    for (let h = 0; h < 12; h++) {
      const [x0, y0] = on(h * 30, 72), [x1, y1] = on(h * 30, 84);
      add("line", { x1: x0, y1: y0, x2: x1, y2: y1, class: "ring" });
      if (h % 3 === 0) { const [x, y] = on(h * 30, 103); add("text", { x, y: y + 8 }, String(h || 12)); }
    }
    add("path", { d: "M-9 0H9M0 -9V9", class: "ring" });
    const [x, y] = on(cwDeg, 78);
    add("line", { x1: 0, y1: 0, x2: x, y2: y, class: "hand" });
    add("circle", { cx: x, cy: y, r: 11, class: "star" });
    return svg;
  }

  interface Page { readonly title: string; readonly nodes: readonly Node[] }

  function placePage(): Page {
    const name = host.placeName();
    return name === "" ? {
      title: "First, where are you?",
      nodes: [el("p", "sc-lead", "Every number for a telescope depends on your place."), button("sc-place", "fi-go sc-wide", "Set my location", goPlace)],
    } : {
      title: `Are you near ${name}?`,
      nodes: [
        el("p", "sc-lead", "Every number for a telescope depends on your place. The nearest town is close enough."),
        button("sc-place-yes", "fi-go sc-wide", "Yes, that is close", () => { placeOk = true; go(at); }),
        button("sc-place", "fi-quiet sc-wide", "No, set my location", goPlace),
      ],
    };
  }
  function goPlace(): void {
    dialog.close();
    host.chooseLocation();
  }

  function page(now: number): Page {
    const s = host.station();
    if (at === "kind") {
      return {
        title: "How does your telescope move?",
        nodes: [list("fi-list", [
          choice("sc-computer", "By computer", "It has a keypad or an app, and turns by itself.", answers?.kind === "computer", () => { kind = "computer"; go("mount"); }),
          choice("sc-hand", "By hand", "You push it, or turn its knobs, yourself.", answers?.kind === "hand", () => { kind = "hand"; go("mount"); }),
        ])],
      };
    }
    if (at === "mount") {
      const same = answers?.kind === kind;
      return {
        title: s.lat >= 0 ? "Does the mount tilt toward the North Star?" : "Does the mount tilt toward the south pole of the sky?",
        nodes: [list("fi-list", [
          choice("sc-flat", "No, or I am not sure", "It turns level and tips up and down. Most do.", same && answers?.equatorial === false, () => settle(false)),
          choice("sc-tilts", "Yes, it tilts", "It is called an equatorial mount. It often has a heavy weight on a bar.", same && answers?.equatorial === true, () => settle(true)),
        ])],
      };
    }
    if (host.guessed() && !placeOk) return placePage();

    const sky = skyTime(now, s);
    const dark = sky.state === "dark";
    const out: Node[] = [];
    if (sky.sunUp) out.push(el("p", "sc-sun", SUN_WORDS));
    const when = (): void => {
      if (sky.state === "waiting") out.push(el("p", "sc-when", `This is for ${fmt12(sky.viewAt)}, when it gets dark.`));
    };

    if (at === "type") {
      const dl = el("dl", "sc-rows");
      for (const r of typedRows(now, s)) {
        const row = el("div");
        const dd = el("dd", "", r.value);
        dd.id = `sc-${r.id}`;
        const also = el("dd", "sc-also", r.also);
        also.id = `sc-${r.id}-also`;
        row.append(el("dt", "", r.label), dd, also);
        dl.append(row);
      }
      out.push(el("p", "sc-lead", "Set the tripod level and turn the telescope on. Then type these in."), dl,
        el("p", "sc-note", "If it later points to the wrong place, check these first. The usual slips are daylight saving, the time zone, and East in place of West."));
      return { title: "Type these in", nodes: out };
    }

    if (at === "finder") {
      const pick = dark ? firstLooks(now, s, 12).find((f) => f.target.kind === "moon") : undefined;
      const star = dark && pick === undefined ? alignStars(now, s)[0] : undefined;
      const mark = pick !== undefined ? "the Moon" : star !== undefined ? `the star ${star.star.name}` : "a far treetop or pole";
      out.push(list("fi-steps sc-steps", [
        "Put in the eyepiece with the biggest number on it. It shows the most sky.",
        `Point the telescope at ${mark}${sky.sunUp ? ", well away from the Sun" : ""}.`,
        "Look in the eyepiece and move until it is in the middle.",
        "Do not move the telescope. Turn the little finder's screws until it is in the middle there too.",
      ], "ol"));
      if (pick !== undefined) out.push(show("sc-show-finder", pick.target, "the Moon"));
      else if (star !== undefined) out.push(show("sc-show-finder", { kind: "spot", name: star.star.name }, star.star.name));
      out.push(el("p", "sc-note", "Now whatever the finder shows, the telescope sees. It is easiest to do in daylight, on something far off along the ground. Never point it anywhere near the Sun. One look can blind you for life."));
      return { title: "Match the finder", nodes: out };
    }

    if (at === "pole") {
      const p = poleFacts(sky.viewAt, s);
      const deg = inScope ? p.scopeDeg : p.eyeDeg;
      when();
      const usable = poleUsable(p, sky.state);
      const tilt = `${p.tilt.toFixed(1)}°`;
      out.push(list("fi-steps sc-steps", [
        `Face the tilted part of the mount ${p.north ? "north" : "south"}.`,
        `Set the tilt scale to ${tilt}.`,
        poleStep(p, sky.state),
      ], "ol"));
      if (p.north && usable && dark) out.push(show("sc-show-pole", { kind: "spot", name: "Polaris" }, "Polaris"));
      if (usable) {
        const box = el("div", "sc-polebox");
        box.append(el("h3", "", "If you have a polar scope"), poleDrawing(deg, p.star),
          el("p", "sc-big", `Put ${p.star} at ${clockWords(deg)}`),
          el("p", "sc-note", inScope ? "As seen in the scope. Most polar scopes turn the view upside down." : "As seen by eye, or in a scope that keeps the view upright."),
          button("sc-flip", "fi-quiet", inScope ? "My scope shows it upright" : "My scope turns it upside down", () => { inScope = !inScope; made = ""; render(); doc.getElementById("sc-flip")?.focus(); }),
          el("p", "sc-note", `Hour angle ${p.hourAngle}. ${p.star} is ${p.offMinutes}′ from the true pole.`));
        out.push(box);
      }
      return { title: `Aim the mount ${p.north ? "north" : "south"}`, nodes: out };
    }

    const more = (): HTMLButtonElement => button("sc-messier", "fi-quiet sc-wide", "More to find: the Messier list", () => host.messier.open({
      red, onClose: (r) => { if (!dialog.open) return; setRed(r); doc.getElementById("sc-messier")?.focus(); },
    }));
    if (sky.state === "none") {
      out.push(el("p", "sc-lead", "It does not get dark here tonight, so there are no stars to use. The Moon is still a fine thing to look at when it is up."));
      if (at !== "stars") out.push(more());
      return { title: at === "stars" ? "Pick two stars" : "Look at these first", nodes: out };
    }
    when();

    if (at === "stars") {
      const picks = alignStars(sky.viewAt, s, hidden);
      out.push(el("p", "sc-lead", picks.length >= 2
        ? "When it asks for stars, pick these names. Use the arrow keys to put each one in the middle of the finder, then of the eyepiece."
        : "Only one good star is left. Wait half an hour, or bring the hidden ones back."));
      out.push(list("sc-cards", picks.map(({ star, aim }, i) => {
        const card = el("div", "sc-card");
        const hide = button(`sc-hide-${i}`, "fi-plain", "Something is in the way", () => {
          hidden = new Set([...hidden, star.name]);
          made = "";
          render();
          title.focus({ preventScroll: true });
        });
        hide.setAttribute("aria-label", `Something is in the way of ${star.name}. Give me another`);
        const acts = el("div", "sc-acts");
        if (dark) acts.append(show(`sc-show-${i}`, { kind: "spot", name: star.name }, star.name));
        acts.append(hide);
        card.append(el("p", "sc-rank", ["First star", "Second star", "One more, if it asks"][i]!), el("h3", "fi-name", star.name),
          el("p", "fi-where", whereLine(aim)), el("p", "fi-look", star.look), el("p", "sc-num", numbersLine(aim)), acts);
        return card;
      })));
      if (hidden.size > 0) out.push(button("sc-unhide", "fi-quiet sc-wide", `Bring back ${hidden.size === 1 ? [...hidden][0] : "the hidden stars"}`, () => { hidden = new Set(); made = ""; render(); title.focus({ preventScroll: true }); }));
      return { title: "Pick two stars", nodes: out };
    }

    const looks = firstLooks(sky.viewAt, s);
    const byHand = answers?.kind === "hand";
    out.push(el("p", "sc-lead", looks.length === 0 ? "Nothing easy is well up just then. Look again in an hour or two."
      : byHand ? "Start with the biggest number eyepiece. Find it in the finder first, then look."
        : "Choose the name on the keypad and let the telescope turn. Start with the biggest number eyepiece."));
    out.push(list("sc-cards", looks.map((f, i) => {
      const card = el("div", "sc-card");
      card.append(el("h3", "fi-name", f.title), el("p", "fi-where", whereLine(f.aim)), el("p", "fi-look", f.see));
      const nums = el("p", "sc-num", byHand ? numbersLine(f.aim) : `On the keypad: ${f.code}`);
      card.append(nums);
      if (answers?.equatorial === true && byHand) card.append(el("p", "sc-num", circlesLine(f.aim)));
      if (dark) {
        const acts = el("div", "sc-acts");
        acts.append(show(`sc-show-${i}`, f.target, f.title.replace(/^The /, "the ")));
        card.append(acts);
      }
      return card;
    })));
    out.push(more());
    return { title: "Look at these first", nodes: out };
  }

  /** What a page is made of: it is built again only when that changes. */
  function keyOf(now: number): string {
    const s = host.station();
    // The clock face moves by the second without the page being remade.
    return [at, s.lat, s.lon, host.guessed(), host.placeName(), placeOk, answers?.kind, answers?.equatorial, inScope, [...hidden].join(),
      at === "kind" || at === "mount" ? "" : Math.floor(now / 60_000)].join("|");
  }
  function render(): void {
    const now = Date.now();
    const key = keyOf(now);
    if (key !== made) {
      made = key;
      const p = page(now);
      const held = body.contains(doc.activeElement) ? doc.activeElement?.id ?? "" : "";
      const y = body.scrollTop;
      title.textContent = p.title;
      body.replaceChildren(...p.nodes);
      body.scrollTop = y;
      if (held !== "") (doc.getElementById(held) ?? title).focus({ preventScroll: true });
      const all = steps(), i = all.indexOf(at as ScopeStep);
      count.textContent = i < 0 ? "Set up my telescope" : `Step ${i + 1} of ${all.length}`;
      const asking = i >= 0 && host.guessed() && !placeOk;
      foot.hidden = at === "kind";
      next.hidden = i < 0 || asking;
      next.textContent = i === all.length - 1 ? "Done" : "Next";
    } else if (at === "type") {
      for (const r of typedRows(now, host.station())) {
        const e = doc.getElementById(`sc-${r.id}`);
        if (e !== null && e.textContent !== r.value) e.textContent = r.value;
      }
    }
  }

  doc.addEventListener("visibilitychange", () => {
    if (!dialog.open) return;
    void lamp?.visibility(!doc.hidden);
    if (!doc.hidden) render();
  });
  const themeTag = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  let pageTheme: string | null = null;
  dialog.addEventListener("close", () => {
    win.clearInterval(clock);
    void lamp?.select(false);
    if (themeTag !== null && pageTheme !== null) themeTag.content = pageTheme;
    pageTheme = null;
  });

  return {
    close: () => { if (dialog.open) dialog.close(); },
    open() {
      if (dialog.open) return;
      if (answers === null) {
        try { answers = readAnswers(win.localStorage.getItem(KEY)); } catch { /* Asked again. */ }
      }
      kind = answers?.kind ?? null;
      hidden = new Set();
      setRed(skyTime(Date.now(), host.station()).state === "dark");
      if (themeTag !== null) { pageTheme = themeTag.content; themeTag.content = "#000000"; }
      dialog.showModal();
      void lamp?.select(true);
      clock = win.setInterval(render, 1000);
      go(steps()[0] ?? "kind");
    },
  };
}
