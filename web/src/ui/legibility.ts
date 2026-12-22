/**
 * The legibility floors (DEC-053, raised by DEC-073): "do what is best for
 * someone who is 60."
 *
 * Numbers, not opinions, so a stylesheet change can fail a test. The gate in
 * legibility.test.ts reads index.html and holds every declared size to these;
 * scripts/touch.mjs holds the same in a real browser, where computed sizes,
 * hit boxes and clipped text can be measured rather than read.
 */

/** No visible text, labels included, under this, in CSS px. */
export const TEXT_FLOOR_PX = 14;
/** Readouts and content — times, names, rows, detail text — no smaller than this. */
export const CONTENT_FLOOR_PX = 16;
/** A thumb's target, wherever the layout allows it (Apple's minimum). */
export const TARGET_PX = 44;
/** Never below this, even where the layout cannot give 44 (WCAG 2.5.8). */
export const TARGET_FLOOR_PX = 24;

/** The selectors whose type is content, held to CONTENT_FLOOR_PX. Each must
 * appear in the stylesheet with a font-size, so a renamed class fails loudly. */
export const CONTENT_SELECTORS: readonly string[] = [
  ".bay .v", ".bay .s", "#station-bay .v", ".stationbar input",
  ".city-opt .n", ".city-opt .d", "#station-status",
  ".lrow .n", ".lrow .d", ".crow .n", ".crow .d",
  ".prow .pbtn .n", ".ptimes", ".pwhere", ".pcap", ".chart-sub", ".chart-where",
  ".focus-context", "#trouble-text",
  // The echo line and the first-visit hint (DEC-055). The ring key's names are
  // labels under their swatches, held to the text floor.
  ".ringecho", ".ringhint",
  // The guess, the invitation and the way to the darkened hours (DEC-073).
  "#guess-words", ".guess button", "#guess-status", "#tonight-line", "#tonight-sign", "#tonight-begin", ".finddoor",
  "#darkened-open", ".stepper label span", ".stepper select",
  ".pvis", ".parc", ".chart-vis", ".chart-note", ".jumpnote", ".verse", ".zone-note", ".passion",
  // The date and time above the countdown, the event's time beside it, the
  // moon's phase on its key, and the date-and-time entry (REQ-017, DEC-057).
  ".when", ".hero i", ".bay .k .phase", ".timeentry input", ".timeentry-note",
];

/** A field's type must be at least this, or iOS Safari zooms the whole page
 * the moment it is focused and leaves the reader to pinch back out. */
export const FIELD_NO_ZOOM_PX = 16;
