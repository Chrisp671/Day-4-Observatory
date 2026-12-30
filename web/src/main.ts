/**
 * Day4 Observatory — the instrument, assembled.
 *
 * Three parts, and this file only joins them (DEC-037):
 *   - scene(): everything the page shows, computed and worded (app/scene.ts).
 *   - the shell: DOM binding and input (app/shell.ts).
 *   - the painters: pure functions of a Scene slice (ui/*).
 * State here is exactly what the viewer can change: the station, the travel
 * offset, the lit ring, the mode, and whether the first-visit hint has done
 * its job. Nothing else is remembered.
 */
import "./styles/experience.css";
import "./styles/keepsake.css";
import "./styles/findit.css";
import "./styles/home.css";
import "./styles/scope.css";
import "./styles/messier.css";
import "./styles/pages.css";
import "./styles/buttons.css";
import { readView, shareFragment } from "./app/share";
import { midnightUp } from "./app/playback";
import { scene, type Scene } from "./app/scene";
import { bind, type BarPlace, type CityOption, type Shell, type Stage } from "./app/shell";
import { loadStation, saveStation, type Station } from "./app/location";
import {
  deviceZone, guessStation, guessWords, locateFailure, LOCATING_WORDS, placed, planKey, refineGuess, UNPLACED_NAME,
} from "./app/firstsky";
import { deviceOffsetHours } from "./app/clockzone";
import { darkenedNextDay, darkenedWords, openingChart } from "./app/scene-plinth";
import { tonightPlan } from "./app/tonight";
import { mountExperience } from "./app/experience";
import { mountFindIt } from "./app/findit";
import type { FindItHost } from "./app/findit-contract";
import { mountKeepsake } from "./app/keepsake";
import { mountHome } from "./app/home";
import { mountScope } from "./app/scope";
import { mountMessier } from "./app/messierlist";
import { COPY_WORDS, keepCopy } from "./app/offline";
import { mountPages, type PageName } from "./app/pages";
import { mountPlace } from "./app/place";
import { mountTogether } from "./app/togetherscreen";
import { cityIndex, cityLabel, coordinateName, placeName, type City, type CityIndex } from "./app/cities";
import { loadCities } from "./app/citydata";
import { answerZip, loadZips, zipTyped, type ZipState } from "./app/zips";
import { useZone, zoneShortName } from "./engine/civil";
import { loadMode, saveMode, type Mode } from "./app/mode";
import { hintSeen, markHintSeen } from "./app/hint";
import { chartLoader, type Chart } from "./app/charts";
import { clockAt, needsTick, returnToPresent, scrubClock, setClock, stepClock } from "./app/freeze";
import {
  ErrorBuffer,
  composeReport,
  fromRejection,
  fromUncaught,
  readBuild,
} from "./app/erroreport";
import { drawChart } from "./ui/chart";
import { jumpNoteStale, jumpTime, noJumpWords, stepTime, type JumpBody, type JumpContext, type JumpKind, type StepUnit } from "./app/timecontrol";
import { parseEntry, toEntryValue } from "./app/timeentry";
import { drawDial } from "./ui/dial";
import { drawEarth } from "./ui/earth";
import { drawFiducial } from "./ui/fiducial";
import { drawFirmament } from "./ui/firmament";
import { drawGrain } from "./ui/grain";
import { drawGround } from "./ui/ground";
import { drawMoon } from "./ui/moon";
import { drawAxis, drawPassionHours, drawWell } from "./ui/passion";
import { drawRete } from "./ui/planetarcs";
import { drawSun } from "./ui/sun";

/* ————— what the viewer can change ————— */
// A link pasted over an already-open app may only change the fragment.
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#sky=")) location.reload();
});
const shared = readView(location.hash);
const invalidLink = !shared && location.hash.startsWith("#sky=");
if (location.hash.startsWith("#sky=")) {
  try { history.replaceState(null, "", location.pathname + location.search); } catch { /* Restricted history. */ }
}
// A station the viewer chose always wins; with none, the first sky is a guess
// from the device's time zone, labelled as one and never saved (DEC-073).
const chosen = shared?.station ?? loadStation();
let station: Station = chosen ?? guessStation(deviceZone(), deviceOffsetHours(Date.now()));
let guessed = chosen === null;
// Every local reading is on the station's clock: a picked city's, or the device's (DEC-060).
useZone(station.tz);

/* ————— the city list (DEC-060) —————
   Shipped with the app as its own data file and fetched once at boot, after
   the first paint, so a search never touches the network and never waits.
   Until it is in, the station is named by its coordinates. */
let cities: CityIndex | null = null;
/** The last search's cities, which a pick refers to by index. */
let cityResults: readonly City[] = [];
let citiesLost = false;
/** A list has arrived, or will not: whatever is being typed is asked again. */
const searchAgain = (): void => {
  shell.searchAgain();
  keepsake.searchAgain();
  together.again();
  place.again();
};
/** US ZIP codes (DEC-077): fetched once, whole, when a digit is first typed. */
let zips: ZipState = "loading";
let zipsAsked = false;
function wantZips(): void {
  if (zipsAsked) return;
  zipsAsked = true;
  zips = "loading";
  void loadZips().then((list) => {
    zips = list ?? "failed";
    searchAgain();
    // A lost connection is worth another try at the next digit.
    if (list === null) zipsAsked = false;
  });
}
/** What the station is called: a picked city's own name, or the nearest city's. */
let stationName: string | undefined;
function nameStation(): void {
  stationName = station.city !== undefined
    ? station.city.split(",")[0]?.trim()
    // A guess without a city is a line on the map: naming a town would overclaim.
    : cities === null || guessed ? undefined : placeName(cities, station.lat, station.lon).text;
}
/** The short name the page is using for the station. */
const shownName = (): string => stationName ?? coordinateName(station.lat, station.lon);
/** The same inside a sentence, where a guess that names no town must not
 * read out the coordinates of its stand-in as if they were the viewer's. */
const spokenName = (): string => guessed && !placed(station) ? UNPLACED_NAME : shownName();
const sayGuess = (): void => {
  if (!guessed) shell.showGuess(null);
  else shell.showGuess(guessWords(placed(station) ? shownName() : null), placed(station));
};
/** A guess that names no town is tried again once the city list is in. Not
 * while the viewer is in the editor: that would close it under their hands.
 * It is called again when they leave it, or a preview is undone. Never a
 * choice, so it neither saves nor outruns an answer still being waited for. */
function refine(): void {
  if (cities === null || !guessed || shell.isChoosing()) return;
  const better = refineGuess(station, deviceZone(), cities);
  if (better === null) return;
  station = better;
  useZone(station.tz);
  nameStation();
  shell.showStation(station);
  shell.setLocating(locating);
  sayGuess();
  openChart();
  tick();
}
/** A new station: remembered, its clock in use, its name worked out. */
let stationRevision = 0;
/** True from asking the browser where we are until it answers or a choice is made. */
let locating = false;
// Repeated previews share one return point. Live clocks resume their
// original offset, while held clocks return to the exact pinned instant.
let previewOrigin: { station: Station; guessed: boolean; offsetMillis: number; frozenAt: number | null } | null = null;
function moveStation(next: Station, action: "preview" | "restore" | "keep" = "keep"): void {
  const preview = action === "preview";
  if (preview) previewOrigin ??= { station, guessed, offsetMillis, frozenAt };
  // Reverting a preview goes back to the guess it left; anything else is a choice.
  guessed = action === "restore" && previewOrigin?.guessed === true;
  if (!preview) previewOrigin = null;
  shell.showPreview(preview);
  stationRevision++;
  locating = false;
  station = next;
  if (!shared && action === "keep") saveStation(station);
  useZone(station.tz);
  nameStation();
  shell.showStation(station);
  shell.stationStatus("");
  sayGuess();
  openChart();
  tick();
  if (action === "restore") refine();
  home.refresh();
  pages.refresh();
  together.moved();
  if (action === "keep") place.done();
}
/** Settle a map preview: this place from now on, or back to the one before it. */
function finishPreview(keep: boolean): void {
  if (!previewOrigin) return;
  if (keep) {
    moveStation(station);
    return;
  }
  offsetMillis = previewOrigin.offsetMillis;
  frozenAt = previewOrigin.frozenAt;
  shell.showFrozen(frozenAt !== null);
  moveStation(previewOrigin.station, "restore");
}
/** Time-travel offset: displayed time = real now + offset. 0 = live. */
let offsetMillis = 0;
let midnight = false;
try {
  midnight = midnightUp(localStorage.getItem("day4.top"));
} catch { /* Storage is optional. */ }
/** Freeze-time (DEC-051): the instant the clock is held at, or null while live.
 * A pinned instant rather than an offset, because a freeze at 23:00 must still
 * read 23:00 an hour later. It is deliberately NOT remembered across visits —
 * unlike the station or the mode, a stale freeze would open on a stopped sky
 * with nothing explaining why. */
let frozenAt: number | null = shared?.at ?? null;
/** What the showing "does not rise" note was true of, or null when none shows.
 * A note outlives neither its station nor its displayed instant (DEC-038). */
let notedFor: JumpContext | null = null;
const jumpContext = (): JumpContext => ({ lat: station.lat, lon: station.lon, offsetMillis, frozenAt });

const LIT_KEY = "day4.lit";
/** The one ring lit on the rete, remembered across visits; Saturn to begin. */
let lit: string | null = (() => {
  try {
    const v = localStorage.getItem(LIT_KEY);
    return v === null ? "Saturn" : v === "" ? null : v;
  } catch {
    return "Saturn";
  }
})();

/** The first-visit hint (DEC-055) has done its job once a planet has been
 * lit or released on any visit — by ring, by key or by row. */
let hinted = hintSeen();

/** Which view is showing: Day 4 on a first visit, then whatever was chosen
 * last. The station and the travel offset are shared by every view. */
let mode: Mode = shared?.mode ?? loadMode();
if (shared) {
  midnight = shared.midnight;
  if (mode !== "constellations") lit = shared.target;
}

/** The constellation chosen in the Constellations view. Until the viewer picks
 * one it is the page's own choice, high and well known (DEC-073). Its chart
 * is fetched only when the view is open. */
let chart: string | null = null;
let chartPicked = false;
const charts = chartLoader("charts/");
let chartData: Chart | null = null;
let chartDataFor: string | null = null;

/* ————— error reporting (DEC-041) —————
 * Captured in memory, bounded, and never transmitted: the module has no fetch
 * and this file sends nothing either. The whole of it is "the visitor is told
 * it broke, and offered a copy they choose to send". Registered before the
 * first tick, so a failure during boot is caught rather than lost.
 *
 * `shell` is read through a holder rather than closed over directly. It is
 * declared below this block, and the `error` and `unhandledrejection` handlers
 * are live from this line — so anything thrown while `bind()` is still running
 * arrives here with `shell` not yet assigned. Closing over the binding directly
 * is a temporal dead zone waiting for the first boot-time exception, and it
 * would throw a *second* error from inside the handler, hiding the first.
 * `shellRef()` therefore tolerates an unassigned shell and says so. */
const troubles = new ErrorBuffer();
let shellRef: Shell | null = null;
const troubleEnv = () => ({
  build: readBuild(document),
  userAgent: window.navigator.userAgent,
  // Local time, not a locale or a zone name: the owner needs to know when, not
  // where the visitor is.
  when: new Date().toLocaleString("en-CA", { hour12: false }),
});
/** Show the affordance the moment something failed, not only on the next tick:
 * an error thrown inside a tick would otherwise be reported by the tick that
 * never completed. */
const noteTrouble = (): void => {
  // Null until `bind()` returns. A failure during boot is still CAPTURED and
  // still counted; it simply has no strip to raise yet, and the count is
  // non-zero by the time one exists.
  shellRef?.showTrouble(troubles.size);
};

window.addEventListener("error", (event: ErrorEvent) => {
  troubles.add(
    fromUncaught(event.message, event.filename, event.lineno, event.colno, event.error, Date.now()),
  );
  noteTrouble();
});
window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
  troubles.add(fromRejection(event.reason, Date.now()));
  noteTrouble();
});

/* ————— choosing a place, from the editor or from the sheet over any screen ————— */
function searchPlaces(query: string): readonly CityOption[] | string | null {
  const typed = zipTyped(query);
  if (typed !== null) {
    wantZips();
    const answer = answerZip(typed, zips);
    cityResults = "city" in answer ? [answer.city] : [];
    if ("note" in answer) return answer.note;
    const { name, region, tz } = answer.city;
    return [{ id: 0, name, detail: `${region} ${answer.zip} · ${zoneShortName(Date.now(), tz)}` }];
  }
  if (cities === null) return null;
  cityResults = cities.search(query, 6);
  const now = Date.now();
  return cityResults.map((c, id) => ({
    id,
    name: c.name,
    detail: `${[c.region, c.country].filter((p) => p !== "").join(", ")} · ${zoneShortName(now, c.tz)}`,
  }));
}
function pickCity(id: number): void {
  const c = cityResults[id];
  if (c === undefined) return;
  // A picked city brings its own clock: the readouts move to its zone.
  moveStation({ lat: c.lat, lon: c.lon, tz: c.tz, city: cityLabel(c) });
}
function locateMe(): void {
  // Said in both places: in the editor, and beside the question at the top
  // of the page, which is the one most first visitors asked from (DEC-073).
  const say = (words: string): void => {
    shell.stationStatus(words);
    shell.guessStatus(guessed ? words : "");
    place.say(words);
  };
  if (!("geolocation" in navigator)) {
    say(locateFailure(null));
    return;
  }
  locating = true;
  shell.setLocating(true);
  say(LOCATING_WORDS);
  const revision = ++stationRevision;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (revision !== stationRevision) return;
      // A located spot keeps the device's clock: it is where the device is.
      moveStation({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    },
    (failure) => {
      if (revision !== stationRevision) return;
      locating = false;
      shell.setLocating(false);
      say(locateFailure(failure.code));
    },
    { timeout: 15000 },
  );
}

function toNow(): void {
  // "Return to the present" includes releasing a held clock. Clearing the offset
  // alone left NOW armed and inert while frozen — the offset is unused then — so
  // the button promised a present it could not reach.
  const next = returnToPresent();
  const wasFrozen = frozenAt !== null;
  offsetMillis = next.offsetMillis;
  frozenAt = next.frozenAt;
  if (wasFrozen) shell.showFrozen(false);
  tick();
}
function showView(next: Mode): void {
  mode = next;
  if (!shared) saveMode(mode);
  shell.showMode(mode);
  shell.showPlace(TAB[mode]);
  // Day 4's stage may have just come back into the layout: refit before painting.
  stage = shell.fit();
  openChart();
  tick();
}

/* ————— the shell ————— */
let showOrbits = false;
const shell = bind(document, {
  onOrientation: (value) => {
    midnight = value;
    try {
      if (!shared) localStorage.setItem("day4.top", value ? "midnight" : "noon");
    } catch { /* Keep the choice for this visit. */ }
    tick();
  },
  onOrbits: (open) => { showOrbits = open; tick(); },
  onStep: (unit: StepUnit, dir: 1 | -1) => {
    const state = clockAt(Date.now(), offsetMillis, frozenAt);
    const target = stepTime(state.displayedUnixMillis, unit, dir);
    if (!toEntryValue(target)) return false;
    const next = stepClock(
      state,
      // Step the DISPLAYED instant, so the sky moves from where it is and a
      // calendar unit keeps the wall-clock hour across a DST boundary.
      target,
      () => target,
    );
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    tick();
    return true;
  },
  onJump: (body: JumpBody, kind: JumpKind) => {
    // The next event of its kind after the dial's instant (DEC-057, amended
    // 2026-12-04). Live, the jump becomes travel; held, it moves the pin, as
    // a step does (DEC-051).
    const state = clockAt(Date.now(), offsetMillis, frozenAt);
    const target = jumpTime(state.displayedUnixMillis, body, kind, station.lat, station.lon);
    if (target === null) {
      shell.jumpNote(body, noJumpWords(body, kind));
      notedFor = jumpContext();
      return;
    }
    const next = stepClock(state, target, () => target);
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    tick();
  },
  onFreeze: () => {
    // Freeze at whatever is on the dial right now, so the button holds the
    // instant the viewer is already looking at; release returns to live.
    frozenAt = frozenAt === null ? clockAt(Date.now(), offsetMillis, null).displayedUnixMillis : null;
    if (frozenAt === null) offsetMillis = 0;
    shell.showFrozen(frozenAt !== null);
    tick();
  },
  onTimeEntry: (value: string) => {
    // What the field holds is not trusted to be a time: cleared, or a year
    // still being typed, it is no instant, and the dial stays where it is.
    const target = parseEntry(value);
    if (target === null) return;
    const next = setClock(clockAt(Date.now(), offsetMillis, frozenAt), target);
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    tick();
  },
  share: (area) => shareFragment({
    mode, midnight, target: mode === "constellations" ? chart : lit,
    at: clockAt(Date.now(), offsetMillis, frozenAt).displayedUnixMillis,
    ...(area ? { station } : {}),
  }),
  sharedArea: shared ? (shared.station ? "approximate" : "own") : invalidLink ? "invalid" : null,
  onBegin: () => experience.open(),
  onKeepsake: () => keepsake.open(),
  onNow: toNow,
  onMode: showView,
  onGo: (to) => goTo(to),
  onFind: (target, back) => findIt.open({
    ...(target === null ? {} : { target }),
    // Once its screen has gone: nothing under an open one can take the focus.
    onDone: () => queueMicrotask(back),
  }),
  darkened: () => {
    const s = currentScene();
    return darkenedWords(s.band.passion, spokenName(), s.marks.travelled,
      darkenedNextDay(clockAt(Date.now(), offsetMillis, frozenAt).displayedUnixMillis, station.lat, station.lon));
  },
  onReport: () => {
    shell.showReport(composeReport(troubles.all(), troubleEnv()));
  },
  onDismissTrouble: () => {
    // The visitor declined to report. Clear the buffer as well as the notice, so
    // a *later* failure raises a fresh strip rather than counting this one again.
    troubles.clear();
    shell.showTrouble(0);
  },
  onPreview: ({ lat, lon }) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    moveStation({ lat, lon }, "preview");
  },
  onFinishPreview: finishPreview,
  onStation: (next: Station) => {
    moveStation(next);
  },
  searchCities: searchPlaces,
  onCity: pickCity,
  onLocate: locateMe,
  // The city on show becomes the viewer's own choice, saved like any other.
  onGuessYes: () => {
    if (guessed && placed(station)) moveStation(station);
  },
  onChoosingLeft: refine,
  onLit: (name: string | null) => {
    lit = name;
    try {
      if (!shared) localStorage.setItem(LIT_KEY, name ?? "");
    } catch {
      /* private mode: the choice simply does not persist */
    }
    if (!hinted) {
      // The first choice, however it was made, retires the hint for good.
      hinted = true;
      if (!shared) markHintSeen();
      shell.showHint(false);
    }
    tick();
  },
  onScrub: (deltaHours: number) => {
    const next = scrubClock(clockAt(Date.now(), offsetMillis, frozenAt), offsetMillis, deltaHours);
    offsetMillis = next.offsetMillis;
    frozenAt = next.frozenAt;
    tick();
  },
  onResize: () => {
    stage = shell.fit();
    firmamentKey = "";
    tick();
  },
  onChart: (name: string) => {
    chartPicked = true;
    chooseChart(name);
    tick();
  },
}, midnight);

/* ————— begin tonight, find it, and the sky on a special day (DEC-073, DEC-074) ————— */
const displayedAt = (): number => clockAt(Date.now(), offsetMillis, frozenAt).displayedUnixMillis;
/** What both guided screens ask of the page. */
const host: FindItHost = {
  at: displayedAt,
  live: () => frozenAt === null && offsetMillis === 0,
  station: () => station,
  // "" with a guess: no place is known, and the walk says so in its own words.
  placeName: () => (guessed && !placed(station) ? "" : shownName()),
  guessed: () => guessed,
  // Find it may have been opened from the Messier list, which waits underneath.
  chooseLocation: () => place.open(() => messier.refresh()),
};
const place = mountPlace(document, {
  placeName: host.placeName,
  guessed: host.guessed,
  search: (query) => searchPlaces(query) ?? (citiesLost ? "The city list could not be loaded. Try again later." : null),
  pick: pickCity,
  yes: () => { if (guessed && placed(station)) moveStation(station); },
  locate: locateMe,
  exact: () => {
    experience.close();
    // Whatever screens led here: nothing under a modal can be typed in.
    for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) d.close();
    leaveHome("day4");
    shell.chooseLocation();
  },
});
const findIt = mountFindIt(document, host);
// Safari shows a button going down only on a page that listens for touches.
document.addEventListener("touchstart", () => {}, { passive: true });
const experience = mountExperience(document, host, findIt);

/* ————— the front door, and the bar that leads everywhere ————— */
const messier = mountMessier(document, {
  station: () => station,
  placeName: host.placeName,
  guessed: host.guessed,
  chooseLocation: () => {
    // It may stand over Set up my telescope, and a chosen town comes back to this list.
    scope.close();
    place.open(() => messier.open());
  },
  findIt,
});
const scope = mountScope(document, {
  messier,
  station: () => station,
  placeName: host.placeName,
  guessed: host.guessed,
  chooseLocation: () => place.open(() => scope.open()),
  findIt,
});
const home = mountHome(document, {
  station: () => station,
  placeName: host.placeName,
  guessed: host.guessed,
  notice: () => invalidLink ? "That sky link did not work, so here is your own sky." : "",
  chooseLocation: () => place.open(),
  begin: () => experience.open(),
  findIt,
});
const pages = mountPages(document, {
  station: () => station,
  placeName: host.placeName,
  guessed: host.guessed,
  choosePlace: () => place.open(),
  findIt,
  full: (which) => leaveHome(which),
  messier: () => messier.open(),
  keepsake: () => keepsake.open(),
  together: () => together.open(),
  copyWords: () => COPY_WORDS[copy()],
});
const copy = keepCopy(window, () => pages.refresh());
/** The new screens are about here and now: a clock moved in the instrument is let
 * go, and so is a place that was only being looked at on the map. */
function toPresent(): void {
  finishPreview(false);
  if (!host.live()) toNow();
}
function goHome(): void {
  covered = true;
  toPresent();
  pages.hide();
  home.show();
  shell.showPlace("home");
  window.scrollTo(0, 0);
}
function goPage(to: PageName): void {
  covered = true;
  toPresent();
  home.hide();
  pages.show(to);
  shell.showPlace(to);
}
const TAB: Readonly<Record<Mode, BarPlace>> = { day4: "more", constellations: "stars", planets: "planets" };
function leaveHome(to: Mode): void {
  covered = false;
  home.hide();
  pages.hide();
  // The stage had no size while the front door stood over it; the view refits it.
  firmamentKey = "";
  showView(to);
  window.scrollTo(0, 0);
}
function goTo(to: BarPlace): void {
  if (to === "home") goHome();
  else if (to === "scope") {
    // Its numbers and its pointing are for where the viewer stands, now.
    toPresent();
    scope.open();
  }
  else goPage(to);
}

/** A place for the keepsake, "Fort Worth, Texas, US" with its ZIP code if that is how it was found. */
const hitFor = (c: City, zip = "") => ({
  label: zip === "" ? cityLabel(c) : `${cityLabel(c)} ${zip}`,
  station: { lat: c.lat, lon: c.lon, tz: c.tz, city: cityLabel(c) },
});
const searchTowns = (query: string): readonly ReturnType<typeof hitFor>[] | string => {
  const typed = zipTyped(query);
  const answer = typed === null ? null : (wantZips(), answerZip(typed, zips));
  if (answer !== null) return "city" in answer ? [hitFor(answer.city, answer.zip)] : answer.note;
  if (cities === null) return citiesLost ? "The city list could not be loaded. Try again later." : "Looking up that place…";
  return cities.search(query, 6).map((c) => hitFor(c));
};
const keepsake = mountKeepsake(document, { station: () => station, placeName: shownName, searchCities: searchTowns });
const together = mountTogether(document, {
  station: () => station,
  placeName: host.placeName,
  guessed: host.guessed,
  chooseLocation: () => place.open(() => together.open()),
  search: searchTowns,
});

/** The invitation is a search over the night, so it is made once a minute at
 * most, and a drag or a held arrow waits until the hand is still. */
let invitedFor = "";
let inviting: number | undefined;
function invite(): void {
  invitedFor = planKey(displayedAt(), station);
  const plan = tonightPlan(displayedAt(), station);
  shell.showInvitation(plan.headline, plan.sign.title);
}
function refreshInvitation(): void {
  const key = planKey(displayedAt(), station);
  if (mode !== "day4" || key === invitedFor) return;
  window.clearTimeout(inviting);
  // A new place is answered at once: its words must not name the old sky.
  const place = (k: string): string => k.slice(k.indexOf("|"));
  if (place(key) !== place(invitedFor)) {
    invite();
    return;
  }
  inviting = window.setTimeout(invite, 300);
}

/** Open on something high and staying, until the viewer picks for themselves. */
function openChart(): void {
  if (mode !== "constellations" || chartPicked) return;
  const name = openingChart(displayedAt(), station);
  if (name !== null) chooseChart(name);
}

/** Choose a constellation and fetch its chart if it is not already here. */
function chooseChart(name: string): void {
  chart = name;
  if (chartDataFor === name) return;
  chartData = null;
  chartDataFor = null;
  shell.chartStatus("loading chart…");
  void charts.load(name).then((data) => {
    if (chart !== name) return; // the viewer has moved on
    chartData = data;
    chartDataFor = name;
    shell.chartStatus(data === null ? "no chart for this one" : "");
    tick();
  });
}

shell.showMode(mode);
shellRef = shell;
// A failure between registering the handlers and finishing boot was captured
// while there was still no shell to raise a notice on. Now there is one, so
// show what the app is already carrying. This cannot rescue a failure *inside*
// `bind` itself — that leaves no shell at all, and nothing can be shown on a
// page that did not finish building — but it covers the window on either side.
noteTrouble();
let stage: Stage = shell.fit();
let firmamentKey = "";

/* ————— the painters, in paint order ————— */
function paint(s: Scene): void {
  const { dial: ctx, firmament: fctx, W, R, dpr, viewport } = stage;

  // The firmament redraws only when the light meaningfully changes.
  const key = `${s.light.key}|${viewport.width}x${viewport.height}`;
  if (fctx !== null && key !== firmamentKey) {
    drawFirmament(fctx, viewport.width, viewport.height, s.light);
    firmamentKey = key;
  }
  // No dial to paint while another view is showing and the stage has never been sized.
  if (ctx === null || W === 0 || mode === "constellations") return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, W);
  drawGrain(ctx, W, W);
  ctx.translate(W / 2, W / 2);

  drawGround(ctx, R, dpr, s.light);
  const dialRotation = midnight ? Math.PI : 0;
  ctx.rotate(dialRotation);
  drawDial(ctx, R, dpr, s.band, midnight);
  drawPassionHours(ctx, R, dpr, s.band, dialRotation);
  ctx.rotate(-dialRotation);
  drawWell(ctx, R, s.light);
  drawAxis(ctx, R, dpr, s.light, dialRotation);
  drawEarth(ctx, R, dpr, s.earth, dialRotation);
  ctx.rotate(dialRotation);
  drawRete(ctx, R, dpr, s.rete);
  drawMoon(ctx, R, dpr, s.moon, dialRotation, s.sun.hours);
  drawSun(ctx, R, dpr, s.sun, s.moon, dialRotation);
  drawFiducial(ctx, R, dpr, s.marks, s.band, dialRotation);
}

/** The constellation chart, when one is chosen and loaded. */
function paintChart(): void {
  const { chart: cctx, chartW, dpr } = stage;
  if (cctx === null || chartW === 0 || mode !== "constellations") return;
  cctx.setTransform(1, 0, 0, 1, 0, 0);
  cctx.clearRect(0, 0, chartW, chartW);
  if (chartData !== null && chartDataFor === chart) drawChart(cctx, chartW, dpr, chartData);
}

/** The Scene for the displayed instant; memoised inside, so cheap to ask twice. */
function currentScene(): Scene {
  const clock = clockAt(Date.now(), offsetMillis, frozenAt);
  return scene({
    showOrbits,
    displayedUnixMillis: clock.displayedUnixMillis,
    nowUnixMillis: clock.nowUnixMillis,
    station,
    ...(stationName === undefined ? {} : { stationName }),
    lit,
    chart,
    overhead: host.live() && previewOrigin === null && host.placeName() !== "",
  });
}

/** The front door or a page stands over the instrument (DEC-080). Nobody sees it
 * then, so nothing of it is worked out; `leaveHome` brings it up to date. */
let covered = shared === null;

/* ————— one tick: compute, paint, bind ————— */
function tick(): void {
  if (jumpNoteStale(notedFor, jumpContext())) {
    shell.clearJumpNotes();
    notedFor = null;
  }
  if (covered) {
    home.refresh();
    pages.refresh();
    return;
  }
  const s = currentScene();
  paint(s);
  paintChart();
  shell.paint(s);
  refreshInvitation();
  home.refresh();
  pages.refresh();
}

/* ————— boot ————— */
shell.showStation(station);
shell.showHint(!hinted);
shell.showFrozen(frozenAt !== null);
nameStation();
sayGuess();
if (mode === "constellations" && shared?.target) {
  chartPicked = true;
  chooseChart(shared.target);
}
openChart();
tick();
// A shared link was sent to show one thing, so it opens on that thing.
if (shared) shell.showPlace(TAB[mode]); else goHome();
void loadCities().then((list) => {
  // No list: the file did not arrive (the app was opened, then the network
  // went) or did not pass its check. Coordinates still name the station and
  // still set it; nothing is broken.
  if (list === null) {
    citiesLost = true;
    searchAgain();
    return;
  }
  cities = cityIndex(list);
  searchAgain();
  refine();
  nameStation();
  sayGuess();
  place.again();
  tick();
});
// The heavens move slowly; for those who ask for reduced motion, the
// instrument follows them once a minute instead of every second.
const cadence = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 60000 : 1000;
// A frozen clock does not advance (DEC-051), so the interval has nothing to do
// and the tick is skipped rather than repainting an identical dial.
setInterval(() => {
  if (needsTick(clockAt(Date.now(), offsetMillis, frozenAt))) tick();
}, cadence);
// Canvas text is set in whatever face is loaded at the moment it is drawn, and
// a canvas does not re-flow when the web font arrives later. A held clock
// (DEC-051) or the reduced-motion cadence would leave the dial's numerals and
// the chart's names in the fallback face for up to a minute, or for good; so
// paint once more whenever a font finishes loading.
try {
  document.fonts.addEventListener("loadingdone", () => tick());
} catch {
  /* no FontFaceSet: the next tick will do */
}
