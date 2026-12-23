/**
 * Day4 Observatory visual tokens (DEC-008): living-cyanotype instrument.
 * Rule: color belongs only to the sky. Palette is a blue-orange
 * complementary pair (DEC-009): Prussian field vs the warm family —
 * sun gold, twilight amber, moon ivory. All other marks are ink.
 */
export const THEME = {
  printDeep: "#081627", // vignette
  printField: "#0E2440", // Prussian field
  inkHi: "#E7F0FA", // primary linework
  inkMid: "#9BB9D6", // secondary linework
  inkLow: "#46648A", // faint linework
  night: "#122A49", // night arc on the dial band
  shadow: "#0A1C33", // dark discs (moon shadow, night hemisphere)
  sunlight: "#F0B310", // Day4 brand gold — the sun, only
  sunName: "#FFC83A", // the word SUN: the sun's gold, lifted until it clears AA at every hour
  keel: "#040A16", // the dark bed under a ring or a word, so no star eats it
  dawn: "#E8955C", // twilight amber — the sky's own color at the boundaries
  moonlight: "#F2EDE0", // the moon, only — warm ivory against the cool inks
  goldSoft: "#E7BE5A", // gold for words and fine lines
  parchment: "#F3ECDA", // Scripture and headings
  starlight: "#FFF9E8", // the brightest stars and their bodies' names
  starName: "#CFE0F1", // a star's name on a dark sky
  fontMono: "'IBM Plex Mono', ui-monospace, monospace",
  fontSerif: "'Fraunces', Georgia, serif",
  fontCaps: "'Cinzel', 'Times New Roman', serif",
} as const;

/** The planets' sky colours, muted — colour only where the sky provides it
 * (DEC-008): Mercury dusk-grey, Venus brilliant white, Mars rust, Jupiter
 * cream, Saturn gold. Shared by the rete, the ledger's swatches and the photo
 * band: one token, never two.
 *
 * Two moved for a 60-year-old's eyes (DEC-053), measured in contrast.test.ts:
 * Saturn deepened from #D9C27E toward ochre so it stands apart from Jupiter's
 * cream for a colour-blind viewer (worst adjacent-pair ΔE 6.3 → 9.1) while its
 * bright ring still clears 3:1 against the daylight sky; Mars lifted from
 * #C97B5A, whose lit ring measured 2.56:1 by day, to a rust that clears 3:1
 * at both the lit and the bright weight. Faint and dim rings are decorative. */
export const PLANET_COLORS: Readonly<Record<string, string>> = {
  Mercury: "#9FA6B8",
  Venus: "#EDEFF4",
  Mars: "#E29B7E",
  Jupiter: "#E3D3AE",
  Saturn: "#C9A84C",
};

/**
 * Gold leaf is a material, not a colour (DEC-016): it has a shadow side, a
 * body, and a specular highlight. A flat yellow reads as paint; this reads as
 * metal. `y0`/`y1` bracket the mark being filled, in the current transform.
 */
export function goldLeaf(
  ctx: CanvasRenderingContext2D,
  y0: number,
  y1: number,
): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, "#FFF7DD");
  g.addColorStop(0.35, "#F7DE93");
  g.addColorStop(0.7, "#D9A62B");
  g.addColorStop(1, "#6E4E12");
  return g;
}

/** The keepsake sheet's sky, zenith to rim. */
export const SHEET_SKY = { high: "#173A63", mid: "#112C4E", low: "#0A1D37" } as const;

/**
 * Begin tonight's two lights (DEC-073). styles/experience.css carries the same
 * values as custom properties, and experience.test.ts holds the two together.
 * Under red light nothing on the screen may be any other colour.
 */
export const WALK_NIGHT = {
  text: THEME.parchment, soft: "#C3D0DE", gold: THEME.goldSoft, go: THEME.goldSoft, goInk: "#0B0F18", focus: "#F7DE93",
  high: "#02040A", mid: "#040B18", hill: "#010308",
} as const;
export const WALK_RED = {
  text: "#F04A36", soft: "#DE4030", gold: "#F04A36", line: "#8E2217", go: "#3A0804", goInk: "#FF5440", quiet: "#0C0100", focus: "#FF5440",
  high: "#000000", mid: "#060000", low: "#150201", hill: "#000000", moon: "#FF6A52",
} as const;

/** Find it's sky (DEC-074), by night and under red light. Red covers every
 * pixel: the brightness of a thing survives, its colour does not. */
export const VIEW_NIGHT = {
  zenith: THEME.keel, low: "#18345C", dayZenith: "#12335C", dayLow: "#4C7197",
  ground: "#070B12", groundDeep: "#020408", rim: "#3A5474",
  bright: THEME.starlight, middling: "#DDE8F6", dim: "#A9C0DA",
  gold: THEME.goldSoft, goldText: WALK_NIGHT.focus, other: "#7E9CBD", text: THEME.parchment, soft: WALK_NIGHT.soft,
  moon: THEME.moonlight, moonDark: "#1A2536", sun: "#FFE9A8", edge: WALK_NIGHT.high,
} as const;
export const VIEW_RED = {
  zenith: WALK_RED.high, low: "#1C0301", dayZenith: "#1C0301", dayLow: WALK_RED.go,
  ground: "#080100", groundDeep: WALK_RED.hill, rim: "#5E150D",
  bright: WALK_RED.focus, middling: WALK_RED.soft, dim: "#A92C1F",
  gold: WALK_RED.gold, goldText: WALK_RED.focus, other: WALK_RED.line, text: WALK_RED.text, soft: WALK_RED.soft,
  moon: WALK_RED.text, moonDark: "#2A0603", sun: WALK_RED.focus, edge: WALK_RED.high,
} as const;

/** The front door's window (DEC-080): its lines and words, and the hill under it. */
export const WINDOW = {
  line: "#BFD3EC", chosen: WALK_NIGHT.focus, name: THEME.parchment, compass: "#E3EBF5", nameShade: "rgba(3,8,20,.9)",
  star: "#FBFAFF", faint: "#DCE7F7", core: "#FFFDF6",
  hill: "#0A1526", hillMid: "#070F1D", hillDeep: "#040913", people: "#050B16", moonlit: "#7F9CC4",
} as const;
/** What stands round the drawn sky: the front door, its bar and pages, and Find it's
 * controls. Their stylesheets write the values out, and palette.test.ts lets
 * them hold no colour that is not in this file. */
export const PANEL = {
  soft: "#D6E0EC", edge: "#8FA9C6", fill: "#12233C", card: "#0E2242", rim: VIEW_NIGHT.rim,
  bar: "#071222", barWord: "#B4C5D8", barLit: "#FFF6DC", goldDeep: "#8A5A00",
  findLine: "#7D6A3C", findCard: "#0A1424", redEdge: "#D93A28",
} as const;
/** The colours an eye really notices in the brightest stars. */
export const STAR_TINT: Readonly<Record<string, string>> = {
  Betelgeuse: "#FFC79A", Aldebaran: "#FFCB9C", Antares: "#FFB48C", Arcturus: "#FFD3A0", Pollux: "#FFE0B8",
  Capella: "#FFF0CC", Rigel: "#D2E2FF", Sirius: "#E6EFFF", Vega: "#DCE8FF", Spica: "#D2E2FF", Regulus: "#DCE8FF",
};

export type Rgb = readonly [number, number, number];
export interface Air { readonly sun: number; readonly top: Rgb; readonly mid: Rgb; readonly low: Rgb; readonly glow: Rgb; readonly glowing: number }
/** The sky's own colours at each height of the Sun, darkest first. */
export const AIR: readonly Air[] = [
  { sun: -18, top: [7, 17, 43], mid: [15, 36, 76], low: [43, 78, 124], glow: [120, 120, 160], glowing: 0 },
  { sun: -12, top: [8, 18, 46], mid: [22, 46, 92], low: [66, 98, 146], glow: [214, 138, 112], glowing: 0.4 },
  { sun: -6, top: [20, 42, 88], mid: [54, 88, 142], low: [150, 150, 176], glow: [255, 164, 96], glowing: 0.85 },
  { sun: 0, top: [44, 88, 146], mid: [110, 150, 192], low: [240, 206, 164], glow: [255, 190, 110], glowing: 1 },
  { sun: 12, top: [34, 98, 172], mid: [92, 156, 214], low: [186, 218, 238], glow: [255, 240, 200], glowing: 0.5 },
];
