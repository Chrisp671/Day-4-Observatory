/**
 * "The sky on the day that mattered" (DEC-073): a date, a place and, if they
 * like, a few words, made into a picture of the sky that stood over it.
 *
 * Nothing here is stored or sent. The words, date and place live in the form
 * and in the picture, and both go when the page does; the picture leaves only
 * by its viewer's own Save, Share or Print. What stood in the sky, and when, is
 * app/keepsake-sky.ts's business: this file knows elements and no astronomy.
 */
import "../styles/keepsake.css";
import { KEEPSAKE_FONTS, paintKeepsake, SHEET, type Caption } from "../ui/skydome";
import { chartLoader, type Chart } from "./charts";
import { CONSTELLATIONS } from "./constellations";
import {
  clockOf, dayStamp, lightNote, MONTHS, readWhen, skyOver, skySentences, whenWords,
} from "./keepsake-sky";
import type { Station } from "./location";
import type { CityHit, KeepsakeHost, MountKeepsake } from "./tonight-contract";
import { VERSE_VERSION, VERSES, type Verse } from "./verse";

export const TITLE_MAX = 60;
/** The sheet is 1200 × 1500 units; twice that prints 8 × 10 in at 300 dpi. */
const PIXELS = 2;

/** One line of plain text: no control characters, no marks that turn the
 * line's direction, no lone surrogates, spaces closed up, and capped. */
export function cleanLine(text: string, max: number): string {
  const plain = text.normalize("NFC")
    .replace(/[\p{Cc}\u2028\u2029]/gu, " ")
    .replace(/[\p{Cs}\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu, "")
    .replace(/\s+/g, " ").trim();
  return Array.from(plain).slice(0, max).join("").trim();
}

/** What the "latin" file of each face holds. Drawing any other letter in those
 * faces, on a canvas or in a field, makes the browser fetch the file of that
 * alphabet, and so tells whoever serves the page which alphabet was typed. */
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
  const search = (): void => {
    const query = place.value.trim();
    if (query === "") {
      showHits([here()]);
      placeSaid.textContent = "Type a city or ZIP code, or choose the place shown here.";
      return;
    }
    const answer = query.length < 2 ? [] : host.searchCities(query);
    const found = typeof answer === "string" ? [] : answer.slice(0, 6);
    showHits(found);
    placeSaid.textContent = typeof answer === "string" ? answer
      : query.length < 2 ? "Type a little more of the name."
      : found.length === 0 ? "No city found by that name yet. Check the spelling, or try a larger town nearby."
        : "Choose the place from this list.";
  };
  place.addEventListener("input", () => {
    // What is typed is not a place until one is picked, so an old choice
    // never stands silently behind new words.
    chosen = null;
    own = false;
    placeError.textContent = "";
    search();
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
      const stamp = dayStamp(when.at, tz);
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

  // Only for words still waiting on a place: a choice made is left alone.
  const searchAgain = (): void => { if (dialog.open && chosen === null && place.value.trim() !== "") search(); };
  return {
    open: () => {
      if (dialog.open) return;
      if (own) choose(here(), true); // follow the page's station until told otherwise
      dialog.showModal();
      searchAgain(); // a list may have arrived while this was closed
      heading.focus();
      dialog.scrollTop = 0;
    },
    searchAgain,
  };
};
