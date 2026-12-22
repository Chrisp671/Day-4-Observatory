/**
 * The words for each thing "Begin tonight" can ever name (DEC-073).
 *
 * Rules these are held to: textbook facts only; `lookFor` says what a bare
 * eye sees, so anything needing a telescope is told in the story and says so;
 * no "above" or "below" inside a star pattern, because half the world sees it
 * the other way up. Scripture is only ever quoted from verse.ts.
 */
import type { SkyTarget } from "./tonight-contract";
import { VERSES, type Verse } from "./verse";

export interface TargetWords {
  /** The name a person would say: "The Big Dipper" for Ursa Major. */
  readonly title: string;
  readonly plural?: boolean;
  readonly lookFor: string;
  readonly story: string;
  /** References into VERSES, best first. */
  readonly verses: readonly string[];
}

const PLANET_VERSES = ["Psalm 19:1", "Isaiah 40:26", "Genesis 1:14", "Psalm 33:6"] as const;
const STAR_VERSES = ["Psalm 147:4", "Isaiah 40:26", "Psalm 33:6", "Psalm 8:3–4", "Psalm 19:1"] as const;

const PLANETS: Readonly<Record<string, TargetWords>> = {
  Mercury: {
    title: "Mercury",
    lookFor: "A small, clear point of light, low where the sky is palest.",
    story: "Mercury goes around the sun in just 88 days. It never strays far from the sun in our sky, so many people have never seen it. Tonight is a good chance.",
    verses: PLANET_VERSES,
  },
  Venus: {
    title: "Venus",
    lookFor: "The brightest point of light in the sky: steady, white, and hard to miss.",
    story: "People call it the evening star or the morning star, but it is a planet wrapped in bright cloud. The cloud throws back sunlight, which is why it shines so. It never strays far from the sun in our sky.",
    verses: PLANET_VERSES,
  },
  Mars: {
    title: "Mars",
    lookFor: "A steady light with a warm, orange-red color.",
    story: "Mars is red because of rust: there is iron in its dust and rock. About every 26 months the earth passes between Mars and the sun, and for a while Mars grows bright.",
    verses: PLANET_VERSES,
  },
  Jupiter: {
    title: "Jupiter",
    lookFor: "A steady, cream-white light, brighter than any star.",
    story: "Jupiter is the largest planet; more than a thousand Earths would fit inside it. In 1610 Galileo saw four moons beside it. A small telescope will show them to you.",
    verses: PLANET_VERSES,
  },
  Saturn: {
    title: "Saturn",
    lookFor: "A steady, pale gold light that hardly twinkles.",
    story: "To the bare eye Saturn is a point of gold; its rings need a small telescope. Galileo saw them in 1610 and could not tell what they were. Saturn takes about 29 years to go once around the sun.",
    verses: PLANET_VERSES,
  },
};

export interface StarPattern extends TargetWords {
  /** Larger is easier to find and better to know. */
  readonly ease: number;
  /** Its pattern is made of faint stars: wants real dark, and no bright Moon. */
  readonly faint?: boolean;
  /** Other stars `lookFor` sends the eye to by name. The pattern is offered
   * only when they too have cleared the rooftops. */
  readonly also?: readonly { readonly star: string; readonly raHours: number; readonly decDeg: number }[];
}

/** Keyed by the name in constellations.ts, whose brightest star places it. */
export const PATTERNS: Readonly<Record<string, StarPattern>> = {
  Orion: {
    title: "Orion", ease: 10,
    also: [{ star: "Betelgeuse", raHours: 5.919, decDeg: 7.407 }],
    lookFor: "Three stars close together in a short, straight row: the belt. Blue-white Rigel shines on one side of it and orange Betelgeuse on the other.",
    story: "Scripture names Orion, in Job and in Amos. Betelgeuse is so large that, put where our sun is, it would swallow the path of the earth. The soft patch near the belt, in Orion’s sword, is a cloud where stars are forming.",
    verses: ["Amos 5:8", "Job 9:9", "Psalm 147:4"],
  },
  "Ursa Major": {
    title: "The Big Dipper", ease: 9,
    lookFor: "Seven stars in the shape of a big ladle: four make the bowl and three make the handle.",
    story: "The two stars at the end of the bowl point toward Polaris, the North Star. The Dipper is part of a larger pattern, the Great Bear. Look closely at the middle star of the handle: many people can see a second, fainter star beside it.",
    verses: ["Job 9:9", "Psalm 147:4", "Isaiah 40:26"],
  },
  Pleiades: {
    title: "The Pleiades", plural: true, ease: 8, faint: true,
    lookFor: "A small, tight huddle of stars, like a tiny dipper. Most people can count six.",
    story: "These stars truly belong together, and they travel through space as a group. Binoculars will show you dozens more. Scripture names them beside Orion, in Job and in Amos.",
    verses: ["Amos 5:8", "Job 9:9", "Psalm 147:4"],
  },
  Cassiopeia: {
    title: "Cassiopeia", ease: 7, faint: true,
    lookFor: "Five stars in a zigzag, like a wide letter W or M.",
    story: "Cassiopeia sits across the North Star from the Big Dipper, so when one is low the other is high. In 1572 a new star blazed here, bright enough to see by day. It was a star exploding, and it faded within about two years.",
    verses: STAR_VERSES,
  },
  Taurus: {
    title: "Taurus", ease: 6,
    lookFor: "One bright orange star, Aldebaran, at the tip of a small V of fainter stars.",
    story: "Aldebaran is a giant star, about 40 times as wide as our sun. The V is a true family of stars called the Hyades. Aldebaran only seems to be one of them; it is much nearer to us.",
    verses: STAR_VERSES,
  },
  "Canis Major": {
    title: "Sirius", ease: 9,
    lookFor: "A brilliant blue-white star, the brightest in the night sky. When it is low it flickers with colors.",
    story: "Sirius is the chief star of Canis Major, the Great Dog. It looks so bright partly because it is near. Even so, its light takes more than eight years to reach us.",
    verses: STAR_VERSES,
  },
  Leo: {
    title: "Leo", ease: 6,
    lookFor: "A bright star, Regulus, with a curve of stars beside it like a hook or a sickle.",
    story: "The curve marks the lion’s head and mane, and Regulus his heart. The sun passes through Leo every year, so the Moon and planets visit too. Regulus spins so fast that it bulges at the middle.",
    verses: STAR_VERSES,
  },
  Scorpius: {
    title: "Scorpius", ease: 8,
    lookFor: "A bright red-orange star, Antares, with a long curved line of stars trailing away like a hook.",
    story: "The name Antares means rival of Mars, because the two have the same color. It is one of the great giant stars. Put where our sun is, it would reach past the path of the earth.",
    verses: STAR_VERSES,
  },
  Cygnus: {
    title: "The Northern Cross", ease: 6, faint: true,
    lookFor: "A large cross of stars, with bright white Deneb at its head.",
    story: "The cross is the main part of Cygnus, the Swan. Under a dark sky the Milky Way runs along it. Deneb is one of the farthest bright stars: its light has traveled well over a thousand years to reach you.",
    verses: STAR_VERSES,
  },
  Lyra: {
    title: "Vega", ease: 7,
    lookFor: "A brilliant blue-white star, one of the very brightest in the sky.",
    story: "Vega is the chief star of Lyra, the Harp. Its light takes about 25 years to reach us. In 1850 it became the first star, after the sun, ever to be photographed.",
    verses: STAR_VERSES,
  },
  Aquila: {
    title: "Altair", ease: 6,
    lookFor: "A bright white star with a fainter star close on each side of it.",
    story: "Altair is the chief star of Aquila, the Eagle. It is a near neighbor, about 17 light years away. It spins once in less than half a day, while our sun takes nearly a month.",
    verses: STAR_VERSES,
  },
  "Boötes": {
    title: "Arcturus", ease: 7,
    lookFor: "A very bright star with a warm, orange glow.",
    story: "Arcturus is the chief star of Boötes, the Herdsman. Follow the curve of the Big Dipper’s handle and it leads you there. It is a giant, about 25 times as wide as our sun.",
    verses: STAR_VERSES,
  },
  Gemini: {
    title: "Gemini", ease: 6,
    also: [{ star: "Castor", raHours: 7.577, decDeg: 31.888 }],
    lookFor: "Two bright stars side by side, Castor and Pollux. Pollux is a little brighter and more golden.",
    story: "Gemini means the Twins, and these two stars mark their heads. Castor looks like one star, but it is six, all bound together. The bare eye sees them as a single point.",
    verses: STAR_VERSES,
  },
  Auriga: {
    title: "Capella", ease: 6,
    lookFor: "A bright, golden-white star, one of the brightest in the northern sky.",
    story: "Capella is the chief star of Auriga, the Charioteer. It looks like one star, but it is two giant stars circling close together. Their light takes a little over 40 years to reach us.",
    verses: STAR_VERSES,
  },
  Crux: {
    title: "The Southern Cross", ease: 9,
    lookFor: "Four bright stars close together in the shape of a small cross or kite.",
    story: "This is the smallest of the 88 constellations. Its long arm points toward the south pole of the sky, where no bright star stands. Travelers in the south have long found their way by it.",
    verses: STAR_VERSES,
  },
  Centaurus: {
    title: "Alpha Centauri", ease: 8,
    lookFor: "A very bright, golden star with another bright star beside it. Together they point toward the Southern Cross.",
    story: "No bright star is nearer to us than this one, after the sun. Even so, its light takes more than four years to arrive. What looks like one star is two like our own sun, circling each other.",
    verses: STAR_VERSES,
  },
  Carina: {
    title: "Canopus", ease: 7,
    lookFor: "A brilliant white star. Only Sirius is brighter in the night sky.",
    story: "Canopus is the chief star of Carina, the Keel of a ship. It is about 300 light years away, and far brighter than our sun. Spacecraft have used it to keep their bearings.",
    verses: STAR_VERSES,
  },
  "Piscis Austrinus": {
    title: "Fomalhaut", ease: 5,
    lookFor: "One bright white star standing by itself, with few others near it.",
    story: "Fomalhaut is the chief star of Piscis Austrinus, the Southern Fish. Its light takes about 25 years to reach us. Large telescopes have found a wide ring of dust around it.",
    verses: STAR_VERSES,
  },
  Eridanus: {
    title: "Achernar", ease: 5,
    lookFor: "A bright, blue-white star standing apart from other bright stars.",
    story: "Achernar marks the end of Eridanus, a long, winding river of stars. The name comes from Arabic words for the river’s end. It spins so fast that it is far wider than it is tall.",
    verses: STAR_VERSES,
  },
};

const MOON_STORY =
  "The Moon makes no light of its own; what you see is sunlight on gray rock. It turns the same face to us all the time. People first walked there in 1969.";

/** The Moon's words follow its lit part. */
export function moonWords(fraction: number): TargetWords {
  const lookFor = fraction >= 0.97
    ? "A bright, round face. The darker patches are wide plains of old lava."
    : fraction >= 0.6
      ? "More than half of it is lit. The darker patches are wide plains of old lava."
      : fraction >= 0.4
        ? "About half of its face is lit, and the other half is in shadow."
        : "A bright, curved sliver. Look for a faint glow on the dark part: that is light from the earth.";
  return {
    title: "The Moon", lookFor, story: MOON_STORY,
    verses: ["Psalm 104:19", "Genesis 1:16", "Jeremiah 31:35"],
  };
}

/** Words for a planet or pattern; null for a name this app never chooses. */
export function wordsFor(target: SkyTarget, moonFraction = 1): TargetWords | null {
  if (target.kind === "moon") return moonWords(moonFraction);
  const table: Readonly<Record<string, TargetWords>> = target.kind === "planet" ? PLANETS : PATTERNS;
  return Object.hasOwn(table, target.name) ? table[target.name] ?? null : null;
}

/** The first fitting verse not already used in this walk. */
export function verseFor(words: TargetWords, used: ReadonlySet<string>): Verse {
  const own = words.verses.flatMap((r) => VERSES.filter((v) => v.reference === r));
  return own.find((v) => !used.has(v.reference)) ??
    VERSES.find((v) => !used.has(v.reference)) ?? (VERSES[0] as Verse);
}
