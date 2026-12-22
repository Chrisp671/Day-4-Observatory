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
