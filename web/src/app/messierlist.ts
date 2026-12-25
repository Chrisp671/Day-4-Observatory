/**
 * THE MESSIER LIST, the screen: what is up tonight, easiest first; all 110,
 * with a search; and one object at a time, drawn as the eyepiece shows it.
 *
 * It wears Find it's dress and its red light, as Set up my telescope does. What
 * is found is kept on this device and nowhere else.
 */
import { awake } from "./awake";
import { fmt12 } from "./clock12";
import { board, eyepiece, glowDefs } from "./eyepiece";
import type { FindIt } from "./findit-contract";
import type { Station } from "./location";
import {
  aimAtMessier, bestTime, darkReturns, foundInOrder, foundWords, keepFound, KIND_SHORT, KIND_WORDS, laterAt, loadFound, LOW, moonlit, neighbor, ordinal,
  searchMessier, upAt, type Found, type Messier,
} from "./messier";
import { dayWords, nightOf } from "./nights";
import { circlesLine, numbersLine, skyTime, whereLine } from "./telescope";
import { VERSES, VERSE_VERSION } from "./verse";

export interface MessierHost {
  station(): Station;
  /** "" while no place is known. */
  placeName(): string;
  guessed(): boolean;
  /** Off to choose a place, and back to this screen when one is kept. */
  chooseLocation(): void;
  readonly findIt: FindIt;
}
export interface MessierList {
  /** `red` follows the screen it was opened from. */
  open(options?: { readonly red?: boolean; readonly onClose?: (red: boolean) => void }): void;
  /** The place changed under it: say what is true there now. */
  refresh(): void;
}

const GROUPS: readonly (readonly [1 | 2 | 3, string])[] = [
  [1, "Easy, even in binoculars"], [2, "Good in a small telescope"], [3, "Faint, for your darkest nights"],
];
const VERSE = VERSES.find((v) => v.reference === "Psalm 147:4")!;
const inline = (name: string): string => name.replace(/^The /, "the ");

export function mountMessier(doc: Document, host: MessierHost): MessierList {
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

  const dialog = el("dialog", "fi sc ms");
  dialog.id = "messier";
  dialog.dataset["screen"] = "list";
  dialog.setAttribute("aria-labelledby", "ms-title");
  const title = el("h2", "fi-title");
  title.id = "ms-title";
  title.tabIndex = -1;
  const count = el("p", "sc-count");
  count.setAttribute("role", "status");
  const redder = button("ms-red", "fi-plain fi-toggle", "Red light", () => setRed(!red));
  const head = el("div", "fi-head");
  head.append(redder, button("ms-close", "fi-plain", "Close", () => dialog.close()));
  const top = el("div", "fi-top");
  top.append(head, count, title);
  const body = el("div", "fi-body");
  const back = button("ms-back", "fi-quiet", "Back", () => leave());
  /** What to do next, always in the same place: go and look, and then say it was found. */
  const main = button("ms-found", "fi-go", "I found it", () => (main.id === "ms-show" ? seek() : mark()));
  const foot = el("div", "fi-foot sc-foot");
  foot.append(back, main);
  dialog.append(glowDefs(doc), top, body, foot);
  doc.body.append(dialog);

  let red = false;
  let view: "up" | "all" | "found" = "up";
  let faint = false;
  let query = "";
  let one: Messier | null = null;
  /** Where the list was left, to come back to. */
  let left = { y: 0, id: "" };
  /** Find it was asked for this one, and it was seen. */
  let seen = 0;
  let found: Found = new Map();
  /** The device refused to write it: this page is the only copy, until one is kept. */
  let unsaved = false;
  /** Just marked, for its one moment. */
  let fresh = 0;
  /** Taken off by a cold thumb: the evening it was found is not lost. */
  let taken = new Map<number, string>();
  let made = "";
  let clock = 0;
  let onClose: ((red: boolean) => void) | undefined;
  const locks = win.navigator.wakeLock;
  const lamp = locks?.request ? awake(() => locks.request("screen"), () => {}, () => doc.hidden) : null;

  function keep(next: Found): void {
    found = next;
    unsaved = !keepFound(next);
  }
  function setRed(on: boolean): void {
    red = on;
    dialog.classList.toggle("red", on);
    redder.setAttribute("aria-pressed", String(on));
  }

  /* ————— the list ————— */
  function row(m: Messier, where: string): HTMLElement {
    const li = el("li");
    const b = button(`ms-${m.n}`, "fi-thing ms-row", "", () => show(m));
    const words = el("span", "ms-words");
    const kind = KIND_SHORT[m.kind];
    words.append(el("span", "fi-name", m.name), el("span", "fi-look", m.name === m.code ? kind : `${m.code}. ${kind}`));
    if (where !== "") words.append(el("span", "fi-where", where));
    if (found.has(m.n)) words.append(el("span", "ms-got", view === "found" ? dayWords(found.get(m.n)!) : "Found"));
    b.append(eyepiece(doc, m, true), words);
    li.append(b);
    return li;
  }
  const rows = (items: readonly HTMLElement[]): HTMLElement => {
    const ul = el("ul", "fi-list");
    ul.append(...items);
    return ul;
  };
  /** One tab stop; the arrows, Home and End change the view, as the main tabs do. */
  const tab = (to: "up" | "all", text: string): HTMLButtonElement => {
    const b = button(`ms-${to}`, "fi-quiet", text, () => choose(to));
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(view === to));
    b.setAttribute("aria-controls", "ms-panel");
    // What was found is neither view, and the way back is still one stop.
    b.tabIndex = view === to || (view === "found" && to === "up") ? 0 : -1;
    b.addEventListener("keydown", (e) => {
      const next = /^Arrow(Left|Right|Up|Down)$/.test(e.key) ? (to === "up" ? "all" : "up") : e.key === "Home" ? "up" : e.key === "End" ? "all" : null;
      if (next === null) return;
      e.preventDefault();
      choose(next);
    });
    return b;
  };
  function choose(to: typeof view): void {
    view = to;
    render(true);
    body.scrollTop = 0;
    (to === "found" ? title : doc.getElementById(`ms-${to}`) ?? title).focus({ preventScroll: true });
  }
  const noDark = (now: number, s: Station): string => {
    const back = darkReturns(now, s);
    return `It does not get dark here tonight.${back === null ? "" : ` Dark nights come back around ${dayWords(nightOf(back)).replace(/, \d{4}$/, "")}.`}`;
  };

  function listNodes(now: number): readonly Node[] {
    const out: Node[] = [];
    const lights = el("div", "ms-lights");
    lights.append(board(doc, found, foundWords(found.size)));
    if (view !== "all") out.push(lights);
    if (found.size > 0 && view === "up") lights.append(button("ms-found-list", "fi-quiet sc-wide", found.size === 1 ? "See the one you found" : `See the ${found.size} you found`, () => choose("found")));
    if (found.size === 0 && view === "up") out.push(el("p", "sc-lead", "Star clusters, glowing clouds and galaxies. Each time you find one, its light here comes on."));
    const tabs = el("div", "ms-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "Which ones to show");
    tabs.append(tab("up", "Up tonight"), tab("all", "All 110"));
    const panel = el("div", "ms-panel");
    panel.id = "ms-panel";
    panel.setAttribute("role", "tabpanel");
    if (view === "found") panel.setAttribute("aria-label", "What you have found");
    else panel.setAttribute("aria-labelledby", `ms-${view}`);
    panel.append(...panelNodes(now));
    out.push(tabs, panel);
    return out;
  }

  function panelNodes(now: number): readonly Node[] {
    const s = host.station(), sky = skyTime(now, s);
    const out: Node[] = [];
    if (view === "found") {
      out.push(el("h3", "ms-group", "What you have found"), found.size === 0 ? el("p", "sc-lead", "Nothing yet.") : rows(foundInOrder(found).map(([m]) => row(m, ""))));
      return out;
    }
    if (host.guessed()) {
      const name = host.placeName();
      out.push(el("p", "sc-note", name === "" ? "We need your place to know what is up." : `This is for the sky near ${name}.`),
        button("ms-place", "fi-quiet sc-wide", "Set my location", () => { dialog.close(); host.chooseLocation(); }));
    }
    const up = sky.state === "none" ? [] : upAt(sky.viewAt, s);
    if (view === "all") {
      const box = el("input", "ms-search");
      box.id = "ms-search";
      box.type = "search";
      box.placeholder = "Number or name";
      box.autocomplete = "off";
      box.value = query;
      box.setAttribute("aria-label", "Search by number, name or constellation");
      const results = el("div");
      const high = new Map(up.map((u) => [u.m.n, u]));
      const fill = (): void => {
        const hits = searchMessier(query);
        results.replaceChildren(hits.length === 0
          ? el("p", "sc-lead", "Nothing by that name. Try a number, like 31, or a constellation, like Orion.")
          : rows(hits.map((m) => row(m, high.has(m.n) ? whereLine(high.get(m.n)!.aim) : ""))));
      };
      box.addEventListener("input", () => { query = box.value; fill(); });
      fill();
      const bar = el("div", "ms-bar");
      bar.append(box, button("ms-clear", "fi-quiet", "Clear", () => { box.value = query = ""; fill(); box.focus(); }));
      out.push(bar, results);
      return out;
    }
    if (sky.state === "none") {
      out.push(el("p", "sc-lead", `${noDark(now, s)} Until then the Moon and the brightest planets are the best things to look at.`));
      return out;
    }
    out.push(el("p", "sc-when", sky.state === "dark" ? `${up.length} are well up right now.` : `${up.length} will be well up at ${fmt12(sky.viewAt)}, when it gets dark.`));
    if (moonlit(sky.viewAt, s)) out.push(el("p", "sc-note", "The Moon is bright. Star clusters show best tonight. Clouds and galaxies will look dimmer."));
    // The first one not yet found is the reason to go out again.
    const next = up.find((u) => u.ease < 3 && !found.has(u.m.n));
    if (next !== undefined) out.push(el("h3", "ms-group", found.size === 0 ? "Start with this one" : "Try this next"), rows([row(next.m, whereLine(next.aim))]));
    const later = laterAt(sky.viewAt, s);
    const lateRows = (): void => {
      if (later.length > 0) out.push(el("h3", "ms-group", "Easy, later tonight"), rows(later.map((l) => row(l.m, `Well up from ${fmt12(l.from)}`))));
    };
    for (const [ease, name] of GROUPS) {
      // Before dark it is a plan for the evening; once dark, what is up comes first.
      if (ease === (sky.state === "dark" ? 3 : 2)) lateRows();
      const these = up.filter((u) => u.ease === ease && u !== next);
      const some = [...these.filter((u) => !found.has(u.m.n)), ...these.filter((u) => found.has(u.m.n))];
      if (some.length === 0) continue;
      out.push(el("h3", "ms-group", name));
      if (ease === 3 && !faint) {
        out.push(button("ms-faint", "fi-quiet sc-wide", some.length === 1 ? "Show the faint one" : `Show ${some.length} faint ones`, () => {
          faint = true;
          render(true);
          doc.getElementById(`ms-${some[0]!.m.n}`)?.focus({ preventScroll: true });
        }));
      } else out.push(rows(some.map((u) => row(u.m, whereLine(u.aim)))));
    }
    const verse = el("p", "ms-verse", `${VERSE.text} `);
    verse.append(el("span", "", `${VERSE.reference} · ${VERSE_VERSION}`));
    out.push(verse);
    return out;
  }

  /* ————— one object ————— */
  function show(m: Messier): void {
    if (one === null) left = { y: body.scrollTop, id: `ms-${m.n}` };
    one = m;
    fresh = 0;
    render(true);
    body.scrollTop = 0;
    title.focus({ preventScroll: true });
  }
  function leave(): void {
    one = null;
    fresh = 0;
    render(true);
    body.scrollTop = left.y;
    (doc.getElementById(left.id) ?? title).focus({ preventScroll: true });
  }
  const canSeek = (now: number): boolean => {
    if (one === null || (host.guessed() && host.placeName() === "")) return false;
    const s = host.station(), sky = skyTime(now, s);
    return sky.state === "dark" && bestTime(one, sky.viewAt, s).state === "up";
  };
  /** Nothing is asked to be marked before it has been looked for. */
  const toSeek = (): boolean => one !== null && !found.has(one.n) && seen !== one.n && canSeek(Date.now());
  function seek(): void {
    if (one === null) return;
    const m = one;
    host.findIt.open({
      target: { kind: "spot", name: m.name }, red,
      onDone: (r) => {
        setRed(r.red);
        if (r.found && !found.has(m.n)) seen = m.n;
        remake("");
        queueMicrotask(() => doc.getElementById(seen === m.n && !found.has(m.n) ? "ms-found" : "ms-show")?.focus());
      },
    });
  }
  function mark(): void {
    if (one === null) return;
    if (found.has(one.n)) return leave();
    keep(new Map(found).set(one.n, nightOf(Date.now())));
    fresh = one.n;
    render(true);
    body.scrollTop = 0;
    // The button under the words is gone now; Done is what comes next.
    main.focus({ preventScroll: true });
  }

  function oneNodes(m: Messier, now: number): readonly Node[] {
    const s = host.station(), sky = skyTime(now, s);
    const out: Node[] = [];
    const got = found.get(m.n);
    if (fresh === m.n) {
      const joy = el("div", "ms-joy");
      joy.append(el("p", "ms-big", found.size === 110 ? "You have found them all." : found.size === 1 ? "Your first of the 110." : `Your ${ordinal(found.size)} of the 110.`),
        board(doc, found, foundWords(found.size), m.n));
      out.push(joy);
    }
    if (got !== undefined) out.push(el("p", "ms-got ms-gotline", `You found it on ${dayWords(got)}.`));
    const picture = el("div", "ms-view");
    picture.append(eyepiece(doc, m), el("p", "sc-lead", m.see));
    out.push(el("p", "sc-note ms-kind", `${KIND_WORDS[m.kind]}, in ${m.constellation}.`), picture);
    const best = sky.state === "none" ? { state: "no", line: noDark(now, s) } : bestTime(m, sky.viewAt, s);
    const aim = aimAtMessier(m, sky.viewAt, s);
    const when = el("div", "sc-card");
    if (best.state === "up") {
      when.append(el("p", "sc-rank", sky.state === "dark" ? "Right now" : `At ${fmt12(sky.viewAt)}, when it gets dark`), el("p", "fi-where", whereLine(aim)));
    }
    when.append(el("p", "fi-look", best.line));
    out.push(when);
    // The one that is not next stands under the words; the next one is at the foot.
    if (canSeek(now)) {
      if (toSeek()) out.push(button("ms-found", "fi-quiet sc-wide", "I found it", () => mark()));
      else {
        const b = button("ms-show", "fi-quiet sc-wide", "Show me where", () => seek());
        b.setAttribute("aria-label", `Show me where ${inline(m.name)} is`);
        out.push(b);
      }
    }
    const facts = el("div", "ms-facts");
    facts.append(el("h3", "ms-group", "For your telescope"),
      el("p", "sc-num", `On the keypad: ${m.code}${m.other === "" ? "" : `, or ${m.other}`}.`),
      el("p", "sc-num", circlesLine(aim)));
    if (best.state === "up" && aim.altitudeDeg >= LOW) facts.append(el("p", "sc-num", numbersLine(aim)));
    facts.append(el("p", "sc-num", `Brightness: magnitude ${m.mag}. Lower is brighter.${m.ease === 3 && m.mag < 9 && m.long > 5 ? " Its light is spread thin, so it looks fainter than that." : ""}`));
    facts.append(el("p", "sc-note", "The picture is drawn as a small telescope shows it under a dark sky. Faint light looks grey to the eye, so do not expect the colors of a photograph."));
    out.push(facts);
    const near = neighbor(m);
    if (near !== null) out.push(button("ms-near", "fi-quiet sc-wide", `Close by: ${inline(near.name)}`, () => show(near)));
    if (got !== undefined) {
      out.push(button("ms-undo", "fi-quiet sc-wide", "Take it off my found list", () => {
        const fewer = new Map(found);
        fewer.delete(m.n);
        keep(fewer);
        taken.set(m.n, got);
        fresh = 0;
        remake("ms-undo");
      }));
    } else if (taken.has(m.n)) {
      out.push(button("ms-undo", "fi-quiet sc-wide", "Taken off. Put it back", () => {
        keep(new Map(found).set(m.n, taken.get(m.n)!));
        taken.delete(m.n);
        remake("ms-undo");
      }));
    }
    return out;
  }

  /** Made again under the same finger. */
  function remake(id: string): void {
    const y = body.scrollTop;
    render(true);
    body.scrollTop = y;
    doc.getElementById(id)?.focus({ preventScroll: true });
  }

  function render(force = false): void {
    const now = Date.now(), s = host.station();
    // The sky moves slowly, and a finger or a keyboard is not to lose its place.
    const key = [one?.n, view, s.lat, s.lon, host.placeName(), Math.floor(now / 300_000)].join("|");
    if (!force && (key === made || body.querySelector("button:active") !== null || doc.activeElement?.id === "ms-search")) return;
    made = key;
    const y = body.scrollTop, held = body.contains(doc.activeElement) ? doc.activeElement?.id ?? "" : "";
    title.textContent = one === null ? "The Messier list" : one.name;
    count.textContent = foundWords(found.size);
    body.replaceChildren(...(one === null ? listNodes(now) : oneNodes(one, now)));
    if (unsaved) body.prepend(el("p", "sc-note", "This device could not save your list. What you changed will be forgotten when you close the page."));
    foot.hidden = one === null;
    const first = toSeek();
    main.id = first ? "ms-show" : "ms-found";
    main.textContent = first ? "Show me where" : one !== null && found.has(one.n) ? "Done" : "I found it";
    if (first) main.setAttribute("aria-label", `Show me where ${inline(one!.name)} is`);
    else main.removeAttribute("aria-label");
    if (force) return;
    body.scrollTop = y;
    if (held !== "") (doc.getElementById(held) ?? title).focus({ preventScroll: true });
  }

  doc.addEventListener("visibilitychange", () => {
    if (!dialog.open) return;
    void lamp?.visibility(!doc.hidden);
    if (!doc.hidden) render();
  });
  const themeTag = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  let pageTheme: string | null = null;
  // Escape goes back one step before it goes out.
  dialog.addEventListener("cancel", (e) => {
    if (one === null) return;
    e.preventDefault();
    leave();
  });
  dialog.addEventListener("close", () => {
    win.clearInterval(clock);
    void lamp?.select(false);
    if (themeTag !== null && pageTheme !== null) themeTag.content = pageTheme;
    pageTheme = null;
    body.replaceChildren();
    onClose?.(red);
    onClose = undefined;
  });

  return {
    open(options = {}) {
      if (dialog.open) return;
      if (unsaved) keep(found); // Perhaps there is room by now.
      else found = loadFound();
      one = null;
      view = "up";
      faint = false;
      fresh = 0;
      taken = new Map();
      query = "";
      onClose = options.onClose;
      setRed(options.red ?? skyTime(Date.now(), host.station()).state === "dark");
      if (themeTag !== null) { pageTheme = themeTag.content; themeTag.content = "#000000"; }
      render(true);
      dialog.showModal();
      void lamp?.select(true);
      clock = win.setInterval(() => render(), 20_000);
      body.scrollTop = 0;
      title.focus({ preventScroll: true });
    },
    refresh: () => { if (dialog.open) render(); },
  };
}
