/**
 * LOOK UP TOGETHER, the screen (DEC-094): pick the city of someone you love, see
 * both skies at one moment, and send them the words. The city is used and let
 * go: it is not kept, not sent, and not in the link.
 */
import { fmt12, unbroken } from "./clock12";
import { drawMoon } from "./experience";
import type { SkyThing } from "./findit-contract";
import { findSky } from "./findsky";
import { pass } from "./invite";
import type { Station } from "./location";
import { drawPatch } from "./skypatch";
import { afterNight, APART_WORDS, besideMoon, dayWord, faceTurn, inline, meet, message, plainDay, type Meeting } from "./together";
import { THEME } from "../ui/theme";

export interface Town { readonly label: string; readonly station: Station }
export interface TogetherHost {
  station(): Station;
  /** "" while no place is known. */
  placeName(): string;
  guessed(): boolean;
  /** Off to choose the viewer's own place, and back to this screen. */
  chooseLocation(): void;
  /** Towns, or words to say instead. */
  search(query: string): readonly Town[] | string;
}
export interface Together {
  open(): void;
  /** The list of towns arrived. */
  again(): void;
  /** The viewer's own place changed. */
  moved(): void;
}
const HOUR = 3_600_000;

export function mountTogether(doc: Document, host: TogetherHost): Together {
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
  const dialog = make("dialog", "fi sc place tg", "", "together");
  dialog.dataset["screen"] = "list";
  dialog.setAttribute("aria-labelledby", "tg-title");
  const title = make("h2", "fi-title", "", "tg-title");
  title.tabIndex = -1;
  const head = make("div", "fi-head");
  head.append(title, button("tg-close", "fi-plain", "Close", () => dialog.close()));
  const top = make("div", "fi-top");
  top.append(head);
  const body = make("div", "fi-body");
  const foot = make("div", "fi-foot sc-foot");
  foot.append(button("tg-back", "fi-quiet", "Back", () => ask()), button("tg-send", "fi-go", "Send it", () => send()));
  dialog.append(top, body, foot);
  doc.body.append(dialog);

  // One sky to reckon with, which needs no star file; one, with it, to paint from.
  const reckon = findSky(), sky = findSky();
  const input = make("input", "pl-in", "", "tg-in");
  input.type = "search";
  input.autocomplete = "off";
  input.setAttribute("enterkeyhint", "search");
  const note = make("p", "sc-lead pl-note");
  note.setAttribute("role", "status");
  const list = make("ul", "fi-list", "", "tg-list");
  const said = make("p", "sc-lead tg-said", "", "tg-said");
  said.setAttribute("role", "status");
  let town: Town | null = null, found: Meeting | null = null, words = "";

  /* ————— who ————— */
  function ask(): void {
    town = null;
    title.textContent = "Look up together";
    foot.hidden = true;
    const label = make("label", "sc-lead", "Their city or ZIP code");
    label.htmlFor = "tg-in";
    const mine = host.placeName(), own: Node[] = [];
    if (host.guessed()) {
      own.push(make("p", "sc-note", mine === "" ? "First we need to know where you are." : `We think you are near ${mine}.`, "tg-guess"),
        button("tg-place", mine === "" ? "fi-go sc-wide" : "fi-quiet sc-wide", "Set my location", () => { dialog.close(); host.chooseLocation(); }));
    }
    body.replaceChildren(make("p", "sc-lead", "Is someone you love far away? We will find a moment when you can both see the same thing in the sky."),
      ...(mine === "" ? own : [label, input, note, list, make("p", "sc-note", "We do not keep their city or send it anywhere."), ...own]));
    find();
    body.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  function find(): void {
    const q = input.value.trim(), got = q === "" ? "" : host.search(q);
    note.textContent = typeof got === "string" ? got : got.length === 0 ? "No match yet. Try the nearest larger town." : "";
    note.hidden = note.textContent === "";
    list.replaceChildren(...(typeof got === "string" ? [] : got).map((t) => {
      const li = make("li"), b = button("", "fi-thing", "", () => { town = t; look(Date.now() + HOUR / 4); });
      const [name = "", ...rest] = t.label.split(", ");
      b.append(make("span", "fi-name", name), make("span", "fi-look", rest.join(", ")));
      li.append(b);
      return li;
    }));
  }
  input.addEventListener("input", find);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); list.querySelector("button")?.click(); }
  });

  /* ————— when ————— */
  /** One half of the frame: the thing as it will hang over that place. */
  function half(name: string, thing: SkyThing, at: number, s: Station, day: string): HTMLElement {
    const f = make("figure"), c = make("canvas"), dpr = Math.min(win.devicePixelRatio || 1, 3);
    c.width = Math.round(180 * dpr);
    c.height = Math.round(170 * dpr);
    c.setAttribute("aria-hidden", "true");
    const kind = thing.target.kind, aim = thing.direction, stars = sky.behind(at, s).stars;
    drawPatch(c, aim, kind === "constellation" ? sky.figure(thing.target.name, at, s) : null,
      kind === "moon" ? besideMoon(stars, aim) : kind === "planet" ? [...stars, { direction: aim, mag: -2.5, name: thing.target.name }] : stars, dpr);
    const ctx = c.getContext("2d");
    if (kind === "moon" && ctx !== null) {
      // The same Moon hangs differently over each of them: its whole face turns.
      const turn = faceTurn(aim, s.lat), { illuminatedFraction, brightLimbRad } = sky.light(at, s).moon;
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate(turn);
      drawMoon(ctx, 0, 0, c.height * 0.27, THEME.moonlight, { illuminatedFraction, brightLimbRad: brightLimbRad - turn });
    }
    const cap = make("figcaption");
    cap.append(make("b", "tg-name", name), make("span", "tg-time", fmt12(at, s.tz)), make("span", "tg-day", day), make("span", "", thing.where));
    f.append(c, cap);
    return f;
  }
  let paint = (): void => {}, asked = 0;
  function look(from: number): void {
    if (town === null) return;
    const now = Date.now(), here = host.station(), there = town.station, first = from < now + HOUR;
    asked = from;
    found = meet(from, here, there, reckon);
    paint = () => {};
    const to = town.label.split(",")[0]!;
    foot.hidden = false;
    said.textContent = "";
    const text = make("p", "", "", "tg-words");
    const letter = make("blockquote", "tg-letter");
    letter.append(text);
    const after = make("p", "sc-note", "A link to this app goes with it. No place does.");
    if (found === null) {
      words = APART_WORDS;
      title.textContent = "Each on your own night";
      const why = make("p", "sc-lead");
      why.append("You and ", make("span", "tg-name", to), " are so far apart that no one thing is high in the dark for you both at the same moment, all year. But you can each look up on your own night.");
      body.replaceChildren(why, letter, after, said);
    } else {
      words = message(found, now, here, there);
      const m = found, day = dayWord(m.at, now, here.tz);
      title.textContent = `${day}, look at ${inline(m.here.title)}`;
      const lead = make("p", "sc-lead");
      if (first && m.at > now + 24 * HOUR) lead.append("Tonight has no moment that works for you both. This is the first night that does.");
      else lead.append("One moment, and you can both see it.");
      const pair = make("div", "tg-pair");
      paint = () => pair.replaceChildren(half("You", m.here, m.at, here, plainDay(m.at, now, here.tz)), half(to, m.there, m.at, there, plainDay(m.at, now, there.tz)));
      paint();
      body.replaceChildren(lead, pair, letter, after, said, button("tg-next", "fi-quiet sc-wide", "Try another night", () => {
        look(afterNight(m.at, here, there));
      }));
    }
    text.textContent = unbroken(words);
    body.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  function send(): void {
    void pass(win, words).then((w) => { said.textContent = w; if (w !== "") said.scrollIntoView({ block: "nearest" }); });
  }

  return {
    open() {
      if (dialog.open) return;
      // Someone may choose before the stars arrive: then the same two skies are painted again, with them.
      void sky.load().then((ok) => { if (ok && dialog.open && town !== null) paint(); });
      input.value = "";
      dialog.showModal();
      ask();
    },
    again: () => { if (dialog.open && town === null) find(); },
    moved() {
      if (!dialog.open) return;
      if (town !== null) {
        look(asked);
        said.textContent = "Your location has changed, so this is worked out again.";
        return;
      }
      const typing = doc.activeElement === input;
      ask();
      if (typing) input.focus();
    },
  };
}
