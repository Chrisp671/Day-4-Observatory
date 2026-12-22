/**
 * "The sky on the day that mattered" (DEC-073): a date, a place and, if they
 * like, a few words, made into a picture of the sky that stood over it.
 *
 * Nothing here is stored or sent. The words, date and place live in the form
 * and in the picture, and both go when the page does; the picture leaves only
 * by its viewer's own Save, Share or Print. The chosen place is read on its
 * own clock through civilIn/instantIn, so the page's zone is never touched.
 */
import "../styles/keepsake.css";
import { civilIn, instantIn } from "../engine/civil";
import { frame } from "../engine/frame";
import { planetBoard } from "../engine/planets";
import {
  buildDome, KEEPSAKE_FONTS, paintKeepsake, SHEET, type Caption, type Dome, type DomeBody,
} from "../ui/skydome";
import { chartLoader, type Chart } from "./charts";
import { CONSTELLATIONS } from "./constellations";
import type { Station } from "./location";
import type { CityHit, KeepsakeHost, MountKeepsake } from "./tonight-contract";
import { compassPoint } from "./transcript";
import { VERSE_VERSION, VERSES, type Verse } from "./verse";

export const TITLE_MAX = 60;
export const YEAR_MIN = 1900;
export const YEAR_MAX = 2100;
/** 9 pm: dark in most places for most of the year, and what "that night" means. */
const DEFAULT_HOUR = 21;
/** The sheet is 1200 × 1500 units; twice that prints 8 × 10 in at 300 dpi. */
const PIXELS = 2;

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const PHASES = [
  "new", "a waxing crescent", "at first quarter", "waxing gibbous",
  "full", "waning gibbous", "at last quarter", "a waning crescent",
] as const;

/** One line of plain text: no control characters, no marks that turn the
 * line's direction, no lone surrogates, spaces closed up, and capped. */
export function cleanLine(text: string, max: number): string {
  const plain = text.normalize("NFC")
    .replace(/[\p{Cc}\u2028\u2029]/gu, " ")
    .replace(/[\p{Cs}\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu, "")
    .replace(/\s+/g, " ").trim();
  return Array.from(plain).slice(0, max).join("").trim();
}

type WhenField = "month" | "day" | "year" | "time";
export interface WhenForm {
  /** 1–12, or 0 when none is chosen. */
  readonly month: number;
  readonly day: string;
  readonly year: string;
  /** "21:00", as a time field gives it. */
  readonly time: string;
  readonly timeUnknown: boolean;
}
export type When =
  | { readonly ok: true; readonly at: number }
  | { readonly ok: false; readonly field: WhenField; readonly message: string };

/** What Google's "latin" file of each face holds. Drawing any other letter in
 * those faces, on a canvas or in a field, makes the browser ask Google for the
 * file of that alphabet, and so tells it which alphabet was typed. */
const LATIN = /^[\u0000-\u00FF\u0131\u0152\u0153\u02C6\u02DA\u02DC\u2000-\u206F\u20AC\u2122\u2212\u2215]*$/;
/** Loads those files and nothing else, whatever was typed. */
export const FONT_SAMPLE = "Day4";

/**
 * Keep a canvas to the letters already here (DEC-073: nothing typed is sent).
 * A piece of text with any other letter in it, and every line of a title that
 * has one, is measured and drawn in the device's own serif instead.
 */
export function keepFontsHome(ctx: CanvasRenderingContext2D, title: string): void {
  const foreign = !LATIN.test(title);
  const inOwnFace = <T>(text: string, draw: () => T): T => {
    const face = ctx.font;
    // Only the title is set in italics a line at a time; the capitals are set
    // letter by letter, and share most of their letters with any title.
    const ofTitle = foreign && face.includes("italic") && title.includes(text);
    if (LATIN.test(text) && !ofTitle) return draw();
    ctx.font = face.replace(/(px)\b.*$/, "$1 Georgia, 'Times New Roman', serif");
    const done = draw();
    ctx.font = face;
    return done;
  };
  const measure = ctx.measureText.bind(ctx), fill = ctx.fillText.bind(ctx), stroke = ctx.strokeText.bind(ctx);
  ctx.measureText = (text) => inOwnFace(text, () => measure(text));
  ctx.fillText = (text, ...at) => inOwnFace(text, () => fill(text, ...at));
  ctx.strokeText = (text, ...at) => inOwnFace(text, () => stroke(text, ...at));
}

/** The instant meant by the form on a place's own clock, or what is wrong, in words. */
export function readWhen(f: WhenForm, tz: string): When {
  const no = (field: WhenField, message: string): When => ({ ok: false, field, message });
  if (!Number.isInteger(f.month) || f.month < 1 || f.month > 12) return no("month", "Please choose the month.");
  if (!/^\d{1,2}$/.test(f.day.trim())) return no("day", "Please type the day as a number, like 14.");
  if (!/^\d{4}$/.test(f.year.trim())) return no("year", "Please type all four digits of the year, like 1985.");
  const y = Number(f.year), d = Number(f.day);
  if (y < YEAR_MIN || y > YEAR_MAX) return no("year", `Please choose a year from ${YEAR_MIN} to ${YEAR_MAX}.`);
  const days = new Date(Date.UTC(y, f.month, 0)).getUTCDate();
  if (d < 1 || d > days) return no("day", `${MONTHS[f.month - 1]} ${y} has ${days} days. Please check the day.`);
  let hour = DEFAULT_HOUR, minute = 0;
  if (!f.timeUnknown) {
    const m = /^(\d{2}):(\d{2})/.exec(f.time);
    hour = Number(m?.[1]);
    minute = Number(m?.[2]);
    if (m === null || hour > 23 || minute > 59) {
      return no("time", "Please enter the time, or tick “I don’t know the time”.");
    }
  }
  return { ok: true, at: instantIn(tz, y, f.month - 1, d, hour, minute) };
}

/** The clock a place is read on: its own, or the device's for a bare spot (DEC-060). */
export function clockOf(station: Station): string {
  return station.tz ?? new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone ?? "UTC";
}

/** "Saturday, June 20, 1998" and "9:00 pm", read back from the instant, so an
 * hour the clocks skipped prints as the hour that was drawn. */
export function whenWords(at: number, tz: string): { readonly date: string; readonly time: string } {
  const c = civilIn(tz, at);
  return {
    date: `${WEEKDAYS[c.weekday]}, ${MONTHS[c.month]} ${c.day}, ${c.year}`,
    time: `${c.hour % 12 || 12}:${String(c.minute).padStart(2, "0")} ${c.hour < 12 ? "am" : "pm"}`,
  };
}

/** What the light was doing, when the stars could not all be seen. */
export function lightNote(sunAltitudeDeg: number, future: boolean): string {
  // The engine's altitude is of the Sun's centre with refraction; its upper
  // edge clears the horizon about a quarter of a degree sooner.
  if (sunAltitudeDeg > -0.27) {
    return future
      ? "The sun will be up. These stars will be there, behind the daylight."
      : "The sun was up. These stars were there, behind the daylight.";
  }
  if (sunAltitudeDeg > -12) {
    return future
      ? "It will be twilight. The fainter stars will still be hidden."
      : "It was twilight. The fainter stars were still hidden.";
  }
  return "";
}

export interface KeepsakeSky {
  readonly dome: Dome;
  readonly sunAltitudeDeg: number;
  readonly moonPhase: string;
}

/** The sky itself: fixed stars turned by sidereal time, wanderers from the engine. */
export function skyOver(charts: readonly Chart[], at: number, station: Station): KeepsakeSky {
  const f = frame(at, station.lat, station.lon);
  const bodies: DomeBody[] = [
    { kind: "sun", name: "Sun", altitudeDeg: f.sun.altitudeDeg, azimuthDeg: f.sun.azimuthDeg },
    {
      kind: "moon", name: "Moon", altitudeDeg: f.moon.altitudeDeg, azimuthDeg: f.moon.azimuthDeg,
      illuminatedFraction: f.moon.illuminatedFraction, brightLimbRad: f.moon.brightLimbRad,
    },
    ...planetBoard(at, station.lat, station.lon).map((p): DomeBody => (
      { kind: "planet", name: p.name, altitudeDeg: p.altitudeDeg, azimuthDeg: p.azimuthDeg })),
  ];
  return {
    dome: buildDome(charts, bodies, f.siderealHours + station.lon / 15, station.lat),
    sunAltitudeDeg: f.sun.altitudeDeg,
    moonPhase: PHASES[Math.floor(f.moon.phaseAngleDeg / 45 + 0.5) % 8] as string,
  };
}

/** The picture in words: for its alt text, and in the open for everyone. */
export function skySentences(sky: KeepsakeSky): string {
  const moon = sky.dome.bodies.find((b) => b.kind === "moon");
  const planets = sky.dome.bodies.filter((b) => b.kind === "planet")
    .map((p) => `${p.name} in the ${compassPoint(p.azimuthDeg)}`);
  const listed = planets.length < 2 ? planets.join("")
    : `${planets.slice(0, -1).join(", ")} and ${planets[planets.length - 1]}`;
  return [
    moon === undefined
      ? "The Moon is below the horizon."
      : `The Moon is ${sky.moonPhase}, in the ${compassPoint(moon.azimuthDeg)}.`,
    planets.length === 0 ? "None of the five bright planets is up." : `Planets above the horizon: ${listed}.`,
  ].join(" ");
}

const verseMark = (v: Verse): string => `${v.reference} · ${VERSE_VERSION}`;
/** First in the list, and at home on any day: he gives them all their names. */
const FIRST_VERSE = "Psalm 147:4";

/** Every chart, or null if even one is missing: a sky with a hole is not the sky. */
async function loadCharts(): Promise<readonly Chart[] | null> {
  const loader = chartLoader();
  const all = await Promise.all(
    CONSTELLATIONS.filter((c) => c.name !== "Pleiades").map((c) => loader.load(c.name)));
  const charts = all.filter((c): c is Chart => c !== null);
  return charts.length === all.length ? charts : null;
}

/* ————— the screen ————— */

type Attrs = Readonly<Record<string, string>>;
type Kids = readonly (Node | string)[];
interface Place { readonly label: string; readonly station: Station }

export const mountKeepsake: MountKeepsake = (doc: Document, host: KeepsakeHost) => {
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K, attrs: Attrs = {}, kids: Kids = [],
  ): HTMLElementTagNameMap[K] => {
    const made = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) made.setAttribute(k, v);
    made.append(...kids);
    return made;
  };
  const number = (id: string, digits: string, placeholder: string): HTMLInputElement => el("input", {
    id, type: "text", inputmode: "numeric", maxlength: digits, autocomplete: "off", placeholder,
    "aria-describedby": "ks-when-error",
  });
  const error = (id: string): HTMLElement => el("p", { class: "ks-error", id, role: "alert" });
  const field = (label: string, input: HTMLElement): HTMLElement =>
    el("div", { class: "ks-field" }, [el("label", { for: input.id }, [label]), input]);

  const heading = el("h2", { id: "keepsake-title", tabindex: "-1" }, ["The sky on the day that mattered"]);
  const close = el("button", { type: "button", class: "ks-close" }, ["Close"]);
  const title = el("input", {
    id: "ks-name", type: "text", autocomplete: "off", maxlength: String(TITLE_MAX), placeholder: "Our wedding",
  });
  const month = el("select", { id: "ks-month", "aria-describedby": "ks-when-error" }, [
    el("option", { value: "0" }, ["Choose"]),
    ...MONTHS.map((m, i) => el("option", { value: String(i + 1) }, [m])),
  ]);
  const day = number("ks-day", "2", "14");
  const year = number("ks-year", "4", "1985");
  const time = el("input", { id: "ks-time", type: "time", value: "21:00", "aria-describedby": "ks-time-error" });
  const unknown = el("input", { id: "ks-unknown", type: "checkbox" });
  const place = el("input", {
    id: "ks-place", type: "text", autocomplete: "off", spellcheck: "false", maxlength: "90",
    "aria-describedby": "ks-place-help ks-place-error",
  });
  const hits = el("ul", { class: "ks-hits", "aria-label": "Places found" });
  hits.hidden = true;
  const placeSaid = el("p", { class: "ks-help", id: "ks-place-help", role: "status" });
  const whenError = error("ks-when-error");
  const timeError = error("ks-time-error");
  const placeError = error("ks-place-error");
  const ordered = [...VERSES].sort((a, b) =>
    Number(b.reference === FIRST_VERSE) - Number(a.reference === FIRST_VERSE));
  const verse = el("select", { id: "ks-verse", "aria-describedby": "ks-verse-text" },
    ordered.map((v, i) => el("option", { value: String(i) }, [v.reference])));
  const verseText = el("p", { class: "ks-verse", id: "ks-verse-text" });
  const said = el("p", { class: "ks-said", role: "status" });

  const form = el("form", { novalidate: "" }, [
    field("Title (you may leave this blank)", title),
    el("fieldset", {}, [
      el("legend", {}, ["The date"]),
      el("div", { class: "ks-date" }, [field("Month", month), field("Day", day), field("Year", year)]),
      whenError,
    ]),
    el("div", {}, [
      field("The time", time),
      el("label", { class: "ks-check" }, [unknown, el("span", {}, ["I don’t know the time"])]),
      timeError,
    ]),
    el("div", {}, [field("The place", place), hits, placeSaid, placeError]),
    el("div", {}, [field("The verse", verse), verseText]),
    el("button", { type: "submit", class: "ks-main" }, ["Make the picture"]),
    said,
  ]);

  const picture = el("img", { alt: "", width: String(SHEET.w), height: String(SHEET.h) });
  const resultHead = el("h3", { tabindex: "-1" }, ["Your picture"]);
  const words = el("p", { class: "ks-words" });
  const save = el("button", { type: "button" }, ["Save picture"]);
  const share = el("button", { type: "button" }, ["Share"]);
  const print = el("button", { type: "button" }, ["Print"]);
  const did = el("p", { class: "ks-said", role: "status" });
  const result = el("section", { class: "ks-result", "aria-label": "Your picture" }, [
    resultHead, el("div", { class: "ks-picture" }, [picture]),
    el("div", { class: "ks-actions" }, [save, share, print]), did, words,
  ]);
  result.hidden = true;

  const dialog = el("dialog", { class: "keepsake", id: "keepsake", "aria-labelledby": "keepsake-title" }, [
    el("div", { class: "ks-top" }, [heading, close]),
    el("p", { class: "ks-lead" }, [
      "A wedding, a birth, a day you will not forget. See the stars that stood over it, and keep the picture. " +
      "Nothing you type is stored or sent.",
    ]),
    el("div", { class: "ks-body" }, [form, result]),
  ]);
  doc.body.append(dialog);

  /* ————— the place ————— */
  let chosen: Place | null = null;
  /** True until the viewer picks or types a place of their own. */
  let own = true;
  const here = (): Place => {
    const station = host.station();
    return { label: station.city ?? host.placeName(), station };
  };
  const choose = (p: Place, isOwn: boolean): void => {
    chosen = p;
    own = isOwn;
    place.value = p.label;
    placeError.textContent = "";
    place.removeAttribute("aria-invalid");
    placeSaid.textContent = p.station.tz === undefined
      ? "The time is read on this device’s clock." : "The time is read on this place’s own clock.";
    showHits([]);
  };
  const showHits = (found: readonly CityHit[]): void => {
    hits.hidden = found.length === 0;
    hits.replaceChildren(...found.map((hit) => {
      const b = el("button", { type: "button" }, [hit.label]);
      b.addEventListener("click", () => {
        choose(hit, false);
        place.focus();
      });
      return el("li", {}, [b]);
    }));
  };
  place.addEventListener("input", () => {
    // What is typed is not a place until one is picked, so an old choice
    // never stands silently behind new words.
    chosen = null;
    own = false;
    placeError.textContent = "";
    const query = place.value.trim();
    if (query === "") {
      showHits([here()]);
      placeSaid.textContent = "Type a city, or choose the place shown here.";
      return;
    }
    const found = query.length < 2 ? [] : host.searchCities(query).slice(0, 6);
    showHits(found);
    placeSaid.textContent = query.length < 2 ? "Type a little more of the name."
      : found.length === 0 ? "No city found by that name yet. Check the spelling, or try a larger town nearby."
        : "Choose the place from this list.";
  });
  place.addEventListener("keydown", (e) => {
    if (hits.hidden) return;
    const first = hits.querySelector("button");
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      if (e.key === "Enter") first?.click(); else first?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault(); // closes the list, not the whole screen
      showHits([]);
    }
  });

  /* ————— the rest of the form ————— */
  const showVerse = (): Verse => {
    const v = ordered[Number(verse.value)] ?? (ordered[0] as Verse);
    verseText.textContent = `${v.text} (${VERSE_VERSION})`;
    return v;
  };
  verse.addEventListener("change", showVerse);
  showVerse();
  unknown.addEventListener("change", () => {
    time.disabled = unknown.checked;
    timeError.textContent = "";
    time.removeAttribute("aria-invalid");
  });
  const complain = (input: HTMLElement, where: HTMLElement, message: string): void => {
    where.textContent = message;
    input.setAttribute("aria-invalid", "true");
    input.focus();
  };

  /* ————— the picture ————— */
  let charts: readonly Chart[] | null = null;
  let made: { readonly file: File; readonly url: string } | null = null;
  // Each request to draw is numbered; a slow one never overwrites a newer.
  let turn = 0;

  const fontsIn = async (): Promise<void> => {
    // A canvas does not repaint when a font arrives. Wait, but not for ever:
    // offline, the fallback faces still make a whole picture.
    try {
      await Promise.race([
        Promise.all(KEEPSAKE_FONTS.map((f) => doc.fonts.load(f, FONT_SAMPLE))),
        new Promise((done) => { setTimeout(done, 4000); }),
      ]);
    } catch { /* The fallback faces will do. */ }
  };

  const makePicture = async (): Promise<void> => {
    for (const e of [whenError, timeError, placeError]) e.textContent = "";
    for (const i of [month, day, year, time, place]) i.removeAttribute("aria-invalid");
    said.textContent = "";
    // Checked in reading order, though a place is needed to know the clock.
    const spot = chosen;
    const tz = clockOf(spot === null ? {} as Station : spot.station);
    const noTime = unknown.checked;
    const when = readWhen({
      month: Number(month.value), day: day.value, year: year.value, time: time.value, timeUnknown: noTime,
    }, tz);
    if (!when.ok) {
      complain({ month, day, year, time }[when.field], when.field === "time" ? timeError : whenError, when.message);
      return;
    }
    if (spot === null) {
      complain(place, placeError, "Please choose a place from the list, so its sky can be found.");
      return;
    }
    const mine = ++turn;
    const v = showVerse();
    const name = cleanLine(title.value, TITLE_MAX);
    const label = cleanLine(spot.label, 90);
    said.textContent = "Drawing the sky…";
    try {
      charts ??= await loadCharts();
      if (mine !== turn) return;
      if (charts === null) {
        said.textContent = "The star charts did not arrive. Please check your connection and try again.";
        return;
      }
      const sky = skyOver(charts, when.at, spot.station);
      const { date, time: clock } = whenWords(when.at, tz);
      const light = lightNote(sky.sunAltitudeDeg, when.at > Date.now());
      const caption: Caption = {
        title: name, date, time: noTime ? "" : clock, place: label,
        notes: [
          ...(noTime ? [`The time is not known, so this is the sky at ${clock}.`] : []),
          ...(light === "" ? [] : [light]),
        ],
        verse: v.text, reference: verseMark(v),
      };
      await fontsIn();
      if (mine !== turn) return;
      const canvas = el("canvas");
      canvas.width = SHEET.w * PIXELS;
      canvas.height = SHEET.h * PIXELS;
      const ctx = canvas.getContext("2d");
      if (ctx === null) throw new Error("no canvas");
      keepFontsHome(ctx, name);
      paintKeepsake(ctx, sky.dome, caption, PIXELS);
      const blob = await new Promise<Blob | null>((done) => { canvas.toBlob(done, "image/png"); });
      canvas.width = canvas.height = 0; // a phone wants those 29 MB back
      if (mine !== turn) return;
      if (blob === null) throw new Error("no picture");
      const c = civilIn(tz, when.at);
      const stamp = [c.year, c.month + 1, c.day].map((n) => String(n).padStart(2, "0")).join("-");
      if (made !== null) URL.revokeObjectURL(made.url);
      const file = new File([blob], `day4-sky-${stamp}.png`, { type: "image/png" });
      made = { file, url: URL.createObjectURL(blob) };
      picture.src = made.url;
      const seen = skySentences(sky);
      picture.alt = [
        `${name === "" ? "A star map" : `“${name}”: a star map`} of the whole sky over ${label} on ${date} at ${clock}.`,
        "North is at the top and east is at the left.", seen, ...caption.notes, `${v.text} ${verseMark(v)}`,
      ].join(" ");
      words.textContent = [
        "The middle of the map is straight overhead, and the gold ring is the horizon. East is on the left, " +
        "as it is when you lie on your back and look up.", seen, ...caption.notes,
      ].join(" ");
      share.hidden = doc.defaultView?.navigator.canShare?.({ files: [file] }) !== true;
      did.textContent = "";
      result.hidden = false;
      dialog.classList.add("ks-made");
      said.textContent = "Your picture is ready.";
      await picture.decode().catch(() => undefined);
      if (mine !== turn || !dialog.open) return;
      resultHead.focus({ preventScroll: true });
      result.scrollIntoView({ block: "start" });
    } catch {
      if (mine === turn) said.textContent = "The picture could not be made on this device. Please try again.";
    }
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); void makePicture(); });

  save.addEventListener("click", () => {
    if (made === null) return;
    const a = el("a", { href: made.url, download: made.file.name });
    dialog.append(a);
    a.click();
    a.remove();
    // The browser does not say whether it kept the file, so neither do we.
    did.textContent = "Look for it in your downloads. On a phone you can also press and hold the picture.";
  });
  share.addEventListener("click", () => {
    if (made === null) return;
    did.textContent = "";
    doc.defaultView?.navigator.share({ files: [made.file] }).catch((e: unknown) => {
      // Closing the share sheet is a choice, not a fault.
      if (e instanceof Error && e.name === "AbortError") return;
      did.textContent = "Sharing did not work here. You can save the picture and send it yourself.";
    });
  });
  // The stylesheet prints the picture alone whenever this screen holds one.
  print.addEventListener("click", () => { doc.defaultView?.print(); });

  close.addEventListener("click", () => { dialog.close(); });
  dialog.addEventListener("close", () => { turn++; said.textContent = ""; showHits([]); });

  return {
    open: () => {
      if (dialog.open) return;
      if (own) choose(here(), true); // follow the page's station until told otherwise
      dialog.showModal();
      heading.focus();
      dialog.scrollTop = 0;
    },
  };
};
