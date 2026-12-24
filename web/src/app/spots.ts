/**
 * Single places a telescope is turned to: the stars a hand controller asks for
 * by name, and the showpieces worth a first look. J2000, from the same bright
 * star list as the charts and from the Messier and NGC catalogues.
 *
 * What is written under "see" is what a small telescope shows an eye, not what
 * a photograph shows: most of these are grey.
 */
import { bareEye, messierNamed } from "./messier";

export interface AlignStar {
  readonly name: string;
  readonly raHours: number;
  readonly decDeg: number;
  readonly mag: number;
  /** Colour, and how to be sure of it. */
  readonly look: string;
}

const star = (name: string, raHours: number, decDeg: number, mag: number, look: string): AlignStar =>
  ({ name, raHours, decDeg, mag, look });

/** Names as hand controllers list them. */
export const ALIGN_STARS: readonly AlignStar[] = [
  star("Sirius", 6.7525, -16.7161, -1.44, "White, and the brightest star of all."),
  star("Canopus", 6.3992, -52.6957, -0.62, "White, and the second brightest star of all."),
  star("Rigil Kentaurus", 14.6601, -60.834, -0.28, "Yellow, the brighter of the two Pointers. Some controllers say Alpha Centauri."),
  star("Arcturus", 14.261, 19.1824, -0.05, "Orange. Follow the curve of the Big Dipper's handle to it."),
  star("Vega", 18.6156, 38.7837, 0.03, "Blue-white, and very bright."),
  star("Capella", 5.2782, 45.998, 0.08, "Yellow-white, and very bright."),
  star("Rigel", 5.2423, -8.2016, 0.18, "Blue-white. It is Orion's foot."),
  star("Procyon", 7.655, 5.225, 0.4, "White. It makes a wide triangle with Sirius and Betelgeuse."),
  star("Achernar", 1.6286, -57.2368, 0.45, "Blue-white, on its own in an empty part of the sky."),
  star("Betelgeuse", 5.9195, 7.4071, 0.45, "Orange-red. It is Orion's shoulder."),
  star("Altair", 19.8464, 8.8683, 0.76, "White, with a fainter star close on each side."),
  star("Aldebaran", 4.5987, 16.5093, 0.87, "Orange. Orion's belt points to it."),
  star("Spica", 13.4199, -11.1613, 0.98, "Blue-white, on its own. The Big Dipper's handle curves to Arcturus, then on to it."),
  star("Antares", 16.4901, -26.432, 1.06, "Red. It is the heart of the Scorpion."),
  star("Pollux", 7.7553, 28.0262, 1.16, "Pale orange. The brighter of the Twins, with Castor close beside it."),
  star("Fomalhaut", 22.9608, -29.6222, 1.17, "White, alone in a quiet part of the sky."),
  star("Deneb", 20.6905, 45.2803, 1.25, "White. It is the top of the Northern Cross."),
  star("Regulus", 10.1395, 11.9672, 1.36, "Blue-white, at the foot of a shape like a backward question mark."),
  star("Alkaid", 13.7923, 49.3133, 1.85, "The last star in the Big Dipper's handle."),
  star("Dubhe", 11.0621, 61.751, 1.81, "Pale orange. The top front corner of the Big Dipper's bowl."),
  star("Mirfak", 3.4054, 49.8612, 1.79, "White, in a small crowd of fainter stars."),
  star("Hamal", 2.1196, 23.4624, 2.01, "Pale orange, and brighter than anything close to it."),
  star("Diphda", 0.7265, -17.9866, 2.04, "Orange, alone in a quiet part of the sky."),
  star("Alpheratz", 0.1398, 29.0904, 2.07, "White. A corner of the Great Square."),
  star("Rasalhague", 17.5822, 12.56, 2.08, "White, and the brightest star in its part of the sky."),
  star("Peacock", 20.4275, -56.7351, 1.94, "Blue-white, on its own in the south."),
];

export const POLARIS: AlignStar =
  star("Polaris", 2.5303, 89.2641, 1.97, "Not very bright. The two end stars of the Big Dipper's bowl point to it.");

export interface Showpiece {
  readonly name: string;
  /** What to choose on a hand controller. */
  readonly code: string;
  readonly raHours: number;
  readonly decDeg: number;
  readonly see: string;
  /** Out of 10: how much it gives a first-time looker. */
  readonly worth: number;
  /** A bright Moon spoils it. */
  readonly faint: boolean;
}

const show = (name: string, code: string, raHours: number, decDeg: number, worth: number, faint: boolean, see: string): Showpiece =>
  ({ name, code, raHours, decDeg, worth, faint, see });

export const SHOWPIECES: readonly Showpiece[] = [
  show("The Orion Nebula", "M42", 5.588, -5.39, 9.5, false, "A soft grey-green cloud with four tiny stars at its heart."),
  show("The Pleiades", "M45", 3.787, 24.105, 8.5, false, "Dozens of blue-white stars. Use your lowest power, or they will not all fit."),
  show("The Andromeda Galaxy", "M31", 0.7123, 41.269, 6.5, true, "A long grey glow, brighter in the middle. That light left it over two million years ago."),
  show("The Double Cluster", "NGC 869", 2.35, 57.13, 7.5, true, "Two heaps of stars side by side. Use your lowest power."),
  show("The Beehive", "M44", 8.673, 19.67, 7, true, "A wide scatter of stars. Use your lowest power."),
  show("Castor", "Castor", 7.5767, 31.888, 6, false, "One star to the eye, two in the telescope. Use a higher power."),
  show("Almach", "Almach", 2.065, 42.33, 6.5, false, "Two stars close together, one gold and one blue."),
  show("Mizar", "Mizar", 13.3988, 54.925, 6.5, false, "The middle star of the Big Dipper's handle. In the telescope it is two."),
  show("Albireo", "Albireo", 19.512, 27.96, 8, false, "Two stars close together, one gold and one blue."),
  show("The Hercules Cluster", "M13", 16.695, 36.46, 7.5, true, "A round grey ball. In a larger telescope its edge breaks into stars."),
  show("The Ring Nebula", "M57", 18.893, 33.029, 5.5, true, "A tiny grey smoke ring. Use a medium power."),
  show("The Wild Duck Cluster", "M11", 18.851, -6.27, 6, true, "A rich, tight crowd of faint stars."),
  show("The Lagoon Nebula", "M8", 18.06, -24.38, 7, true, "A grey cloud with a cluster of stars beside it."),
  show("Omega Centauri", "NGC 5139", 13.4464, -47.479, 9, true, "A huge round ball of thousands of faint stars."),
  show("47 Tucanae", "NGC 104", 0.4014, -72.081, 9, true, "A round ball of stars, very bright in the middle."),
  show("The Jewel Box", "NGC 4755", 12.894, -60.36, 8, false, "A small, bright cluster with one orange star in it."),
];

export interface Spot {
  readonly name: string;
  readonly raHours: number;
  readonly decDeg: number;
  /** A star's own brightness; null for what the eye alone may not see. */
  readonly mag: number | null;
  readonly look: string;
}

/** By name, for Find it. */
export function spot(name: string): Spot | null {
  const s = name === POLARIS.name ? POLARIS : ALIGN_STARS.find((x) => x.name === name);
  if (s !== undefined) return s;
  const m = messierNamed(name);
  const p = SHOWPIECES.find((x) => x.name === name) ?? m;
  return p === null ? null : {
    name: p.name, raHours: p.raHours, decDeg: p.decDeg, mag: null,
    look: m !== null ? bareEye(m) : "Your eye alone may see nothing here. Aim the telescope at this place.",
  };
}
