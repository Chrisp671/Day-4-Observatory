/**
 * The 110 of Charles Messier's list. Places are J2000. Places, sizes and
 * brightness are from NASA's HEASARC copy of the catalogue (Sky Catalogue
 * 2000.0), with the modern centres of M17, M39, M41, M45 and M67, and M102 as
 * NGC 5866, which most lists now take it to be.
 *
 * What is written last is what a small telescope shows an eye under a dark
 * sky, in our own words, not what a photograph shows.
 *
 * number | other name | common name | RA hours | Dec degrees | constellation |
 * kind | length ′ | width ′ | magnitude | how easy | what you will see
 *
 * Kinds: o loose cluster, g ball of stars, x galaxy, c cloud, p shell of a
 * dying star, r remains of an exploded star, m Milky Way star cloud, d a pair,
 * a four stars, n a cluster in a faint cloud. Easy: 1 shows well in binoculars, 2 in a small telescope, 3 is faint.
 */
export const MESSIER_ROWS = `
1|NGC 1952|The Crab Nebula|5.575|22.02|Taurus|r|6|4|8.4|3|A dim oval patch, like a thumbprint. It is what is left of a star seen to explode in the year 1054.
2|NGC 7089||21.558|-0.82|Aquarius|g|13|13|6.5|2|A bright round glow that gets brighter toward the middle.
3|NGC 5272||13.703|28.38|Canes Venatici|g|16|16|6.4|2|A bright round ball of light. In a larger telescope its edge breaks into tiny stars.
4|NGC 6121||16.393|-26.53|Scorpius|g|26|26|5.9|2|A large, soft ball close to the red star Antares. Look for a line of stars across its middle.
5|NGC 5904||15.31|2.08|Serpens|g|17|17|5.8|2|One of the finest balls of stars, bright in the middle and grainy at the edge.
6|NGC 6405|The Butterfly Cluster|17.668|-32.22|Scorpius|o|15|15|4.2|1|Bright stars set in the shape of open wings.
7|NGC 6475|Ptolemy's Cluster|17.898|-34.82|Scorpius|o|80|80|3.3|1|A wide, bright scatter of stars. Use your lowest power, or binoculars.
8|NGC 6523|The Lagoon Nebula|18.063|-24.38|Sagittarius|c|90|40|5.8|1|A grey cloud with a cluster of stars beside it.
9|NGC 6333||17.32|-18.52|Ophiuchus|g|9|9|7.9|2|A small round glow with a brighter middle.
10|NGC 6254||16.952|-4.1|Ophiuchus|g|15|15|6.6|2|A soft round ball. M12 is close by, so look at both.
11|NGC 6705|The Wild Duck Cluster|18.852|-6.27|Scutum|o|14|14|5.8|1|A rich, tight crowd of faint stars.
12|NGC 6218||16.787|-1.95|Ophiuchus|g|14|14|6.6|2|A soft, loose ball, a little less packed than its neighbor M10.
13|NGC 6205|The Hercules Cluster|16.695|36.47|Hercules|g|17|17|5.9|2|A round grey ball. In a larger telescope its edge breaks into stars.
14|NGC 6402||17.627|-3.25|Ophiuchus|g|12|12|7.6|2|A smooth, round, even glow. Its stars are too faint to see one by one.
15|NGC 7078||21.5|12.17|Pegasus|g|12|12|6.4|2|A bright ball with a very bright, sharp middle.
16|NGC 6611|The Eagle Nebula|18.313|-13.78|Serpens|n|7|7|6|2|A small group of stars. The glow around them is very faint and needs a dark sky.
17|NGC 6618|The Swan Nebula|18.341|-16.17|Sagittarius|c|46|37|7|2|A bright bar of light with a small hook at one end, like a swan on water.
18|NGC 6613||18.332|-17.13|Sagittarius|o|9|9|6.9|2|A small, thin handful of stars.
19|NGC 6273||17.043|-26.27|Ophiuchus|g|14|14|7.2|2|A ball of stars that looks slightly squashed.
20|NGC 6514|The Trifid Nebula|18.043|-23.03|Sagittarius|c|29|27|8.5|3|A faint glow around a pair of stars. The dark lanes that split it need a larger telescope.
21|NGC 6531||18.077|-22.5|Sagittarius|o|13|13|5.9|1|A small, neat group of stars, close to the Trifid Nebula.
22|NGC 6656||18.607|-23.9|Sagittarius|g|24|24|5.1|1|A big, bright ball of stars. Many show one by one, even in a small telescope.
23|NGC 6494||17.947|-19.02|Sagittarius|o|27|27|5.5|1|A wide, even spread of faint stars.
24|IC 4715|The Small Sagittarius Star Cloud|18.282|-18.48|Sagittarius|m|90|40|4.5|1|A bright piece of the Milky Way. Sweep slowly through it at your lowest power.
25|IC 4725||18.527|-19.25|Sagittarius|o|32|32|4.6|1|A bright, loose cluster with a yellow star near the middle.
26|NGC 6694||18.753|-9.4|Scutum|o|15|15|8|2|A small, faint group of stars.
27|NGC 6853|The Dumbbell Nebula|19.993|22.72|Vulpecula|p|8|6|7.4|2|A soft grey glow, narrow in the middle like an apple core.
28|NGC 6626||18.408|-24.87|Sagittarius|g|11|11|6.9|2|A small, bright, round glow near the top star of the Teapot.
29|NGC 6913||20.398|38.53|Cygnus|o|7|7|6.6|2|A few stars set like a tiny dipper.
30|NGC 7099||21.673|-23.18|Capricornus|g|11|11|7.5|2|A small ball with a bright middle and short lines of stars at its edge.
31|NGC 224|The Andromeda Galaxy|0.712|41.27|Andromeda|x|178|63|3.4|1|A long grey glow, brighter in the middle. That light left it over two million years ago.
32|NGC 221||0.712|40.87|Andromeda|x|8|6|8.2|2|A small, bright, round smudge beside the Andromeda Galaxy. It looks almost like a blurred star.
33|NGC 598|The Triangulum Galaxy|1.565|30.65|Triangulum|x|62|39|5.7|3|A large, very faint glow. Use your lowest power and a truly dark sky.
34|NGC 1039||2.7|42.78|Perseus|o|35|35|5.2|1|A bright, loose cluster with several stars in pairs.
35|NGC 2168||6.148|24.33|Gemini|o|28|28|5.1|1|A rich, wide spread of stars, some of them in curving lines.
36|NGC 1960||5.602|34.13|Auriga|o|12|12|6|1|A small, bright, scattered group of white stars.
37|NGC 2099||5.873|32.55|Auriga|o|24|24|5.6|1|The richest cluster in its part of the sky: a dusting of faint stars with an orange one near the middle.
38|NGC 1912||5.478|35.83|Auriga|o|21|21|6.4|1|A loose cluster that some people see as a cross.
39|NGC 7092||21.53|48.43|Cygnus|o|32|32|4.6|1|A few bright stars, spread wide in a triangle. Use your lowest power.
40|||12.373|58.08|Ursa Major|d|1|1|8|2|Only two faint stars close together. Messier was looking for a cloud reported there, and wrote these down.
41|NGC 2287||6.767|-20.76|Canis Major|o|38|38|4.5|1|A bright, loose cluster just south of Sirius.
42|NGC 1976|The Orion Nebula|5.59|-5.45|Orion|c|66|60|4|1|A soft grey-green cloud with four tiny stars at its heart.
43|NGC 1982||5.593|-5.27|Orion|c|20|15|9|2|A small, round puff of light around one star, right beside the Orion Nebula.
44|NGC 2632|The Beehive|8.673|19.67|Cancer|o|95|95|3.1|1|A wide scatter of stars. Use your lowest power.
45||The Pleiades|3.787|24.105|Taurus|o|110|110|1.2|1|Dozens of blue-white stars. Use your lowest power, or they will not all fit.
46|NGC 2437||7.697|-14.82|Puppis|o|27|27|6.1|2|A rich, even cloud of faint stars, right beside the brighter M47.
47|NGC 2422||7.61|-14.5|Puppis|o|30|30|4.4|1|A bright, rough scatter of stars.
48|NGC 2548||8.23|-5.8|Hydra|o|54|54|5.8|1|A large, loose cluster with a small chain of stars through its middle.
49|NGC 4472||12.497|8|Virgo|x|9|7|8.4|2|A small, round, misty spot with a bright middle.
50|NGC 2323||7.053|-8.33|Monoceros|o|16|16|5.9|1|A small cluster of stars, some of them in curving lines.
51|NGC 5194|The Whirlpool Galaxy|13.498|47.2|Canes Venatici|x|11|8|8.1|3|Two soft spots of light side by side: a galaxy and its smaller companion. The spiral needs a larger telescope.
52|NGC 7654||23.403|61.58|Cassiopeia|o|13|13|6.9|2|A rich little cluster with one brighter star at its edge.
53|NGC 5024||13.215|18.17|Coma Berenices|g|13|13|7.7|2|A small, round glow, a little brighter in the middle.
54|NGC 6715||18.918|-30.48|Sagittarius|g|9|9|7.7|2|A small, bright, round spot. It looks like a star that will not come to focus.
55|NGC 6809||19.667|-30.97|Sagittarius|g|19|19|7|2|A large, loose, pale ball of stars.
56|NGC 6779||19.277|30.18|Lyra|g|7|7|8.2|2|A small, faint, round glow among many stars.
57|NGC 6720|The Ring Nebula|18.893|33.03|Lyra|p|1.4|1|9|2|A tiny grey smoke ring. Use a medium power.
58|NGC 4579||12.628|11.82|Virgo|x|5|4|9.8|3|A faint, round smudge with a brighter middle.
59|NGC 4621||12.7|11.65|Virgo|x|5|3|9.8|3|A small, faint oval. M60 is close by and brighter.
60|NGC 4649||12.728|11.55|Virgo|x|7|6|8.8|3|A small, round, misty spot with a bright middle.
61|NGC 4303||12.365|4.47|Virgo|x|6|5|9.7|3|A faint, round smudge.
62|NGC 6266||17.02|-30.12|Ophiuchus|g|14|14|6.6|2|A bright round glow, with its middle a little to one side.
63|NGC 5055|The Sunflower Galaxy|13.263|42.03|Canes Venatici|x|12|8|8.6|3|A soft oval glow with a bright middle.
64|NGC 4826|The Black Eye Galaxy|12.945|21.68|Coma Berenices|x|9|5|8.5|3|A soft oval glow. The dark mark beside its middle needs a larger telescope.
65|NGC 3623||11.315|13.08|Leo|x|10|3|9.3|3|A faint, narrow streak. M66 is in the same view.
66|NGC 3627||11.337|12.98|Leo|x|9|4|9|3|A faint oval glow, a little brighter than its neighbor M65.
67|NGC 2682||8.855|11.81|Cancer|o|30|30|6.9|2|A soft cloud of many faint stars. It is one of the oldest clusters of its kind that we know.
68|NGC 4590||12.658|-26.75|Hydra|g|12|12|8.2|2|A small, pale, round glow.
69|NGC 6637||18.523|-32.35|Sagittarius|g|7|7|7.7|2|A small, round spot with a bright middle.
70|NGC 6681||18.72|-32.3|Sagittarius|g|8|8|8.1|2|A small, round spot, much like its neighbor M69.
71|NGC 6838||19.897|18.78|Sagitta|g|7|7|8.3|2|A faint, misty patch in the middle of the little Arrow. A few tiny stars may show in it.
72|NGC 6981||20.892|-12.53|Aquarius|g|6|6|9.4|3|A very small, faint, round glow.
73|NGC 6994||20.982|-12.63|Aquarius|a|3|3|9|3|Only four faint stars, close together.
74|NGC 628||1.612|15.78|Pisces|x|10|9|9.2|3|A very faint, round glow, one of the hardest on the list. Save it for your darkest night.
75|NGC 6864||20.102|-21.92|Sagittarius|g|6|6|8.6|3|A tiny, round spot, very bright in the middle.
76|NGC 650|The Little Dumbbell|1.707|51.57|Perseus|p|2.7|1.8|10.1|3|A tiny, faint bar of light. Use a medium power.
77|NGC 1068||2.712|-0.02|Cetus|x|7|6|8.8|3|A small round smudge with a bright, starlike middle.
78|NGC 2068||5.778|0.05|Orion|c|8|6|8|3|A small, faint puff of light around two stars.
79|NGC 1904||5.408|-24.55|Lepus|g|9|9|8|2|A small, round glow with a brighter middle. In the north it is a rare ball of stars for winter.
80|NGC 6093||16.283|-22.98|Scorpius|g|9|9|7.2|2|A small, very bright, round spot, like a comet with no tail.
81|NGC 3031|Bode's Galaxy|9.927|69.07|Ursa Major|x|26|14|6.8|2|A soft oval with a bright middle. M82 is in the same view at low power.
82|NGC 3034|The Cigar Galaxy|9.93|69.68|Ursa Major|x|11|5|8.4|2|A thin, bright streak, close beside M81.
83|NGC 5236|The Southern Pinwheel|13.617|-29.87|Hydra|x|11|10|7.6|3|A large, soft, round glow with a small bright middle.
84|NGC 4374||12.418|12.88|Virgo|x|5|4|9.3|3|A small, round smudge. M86 is in the same view.
85|NGC 4382||12.423|18.18|Coma Berenices|x|7|5|9.2|3|A small, round, misty spot with a bright middle.
86|NGC 4406||12.437|12.95|Virgo|x|7|6|9.2|3|A small, round smudge beside M84. A larger telescope shows more galaxies all around them.
87|NGC 4486||12.513|12.4|Virgo|x|7|7|8.6|3|A round, misty spot. At its heart is the first black hole ever to have its picture made.
88|NGC 4501||12.533|14.42|Coma Berenices|x|7|4|9.5|3|A faint, narrow oval.
89|NGC 4552||12.595|12.55|Virgo|x|4|4|9.8|3|A tiny, round smudge with a bright middle.
90|NGC 4569||12.613|13.17|Virgo|x|10|5|9.5|3|A faint, narrow oval with a small bright middle.
91|NGC 4548||12.59|14.5|Coma Berenices|x|5|4|10.2|3|One of the faintest on the list: a small, dim, round glow.
92|NGC 6341||17.285|43.13|Hercules|g|11|11|6.5|2|A bright, tight ball of stars. It would be famous if M13 were not so near.
93|NGC 2447||7.743|-23.87|Puppis|o|22|22|6.2|1|A bright little cluster shaped like a wedge.
94|NGC 4736||12.848|41.12|Canes Venatici|x|11|9|8.1|2|A small, round glow with a very bright middle.
95|NGC 3351||10.733|11.7|Leo|x|7|5|9.7|3|A faint, round smudge. M96 is close by and brighter.
96|NGC 3368||10.78|11.82|Leo|x|7|5|9.2|3|A faint oval with a brighter middle.
97|NGC 3587|The Owl Nebula|11.247|55.02|Ursa Major|p|3.4|3.3|9.9|3|A faint, round, even disk. The two dark eyes of the owl need a larger telescope.
98|NGC 4192||12.23|14.9|Coma Berenices|x|10|3|10.1|3|A long, thin, very faint streak.
99|NGC 4254||12.313|14.42|Coma Berenices|x|5|5|9.8|3|A faint, round smudge.
100|NGC 4321||12.382|15.82|Coma Berenices|x|7|6|9.4|3|A faint, round glow with a small brighter middle.
101|NGC 5457|The Pinwheel Galaxy|14.053|54.35|Ursa Major|x|27|26|7.7|3|A large glow so faint that it is easy to pass over. Move the telescope a little and watch for it.
102|NGC 5866||15.108|55.76|Draco|x|6|3|9.9|3|A small, bright, narrow streak. Nobody is sure which galaxy Messier's friend saw, but most lists choose this one.
103|NGC 581||1.553|60.7|Cassiopeia|o|6|6|7.4|2|A small triangle of stars with an orange one inside.
104|NGC 4594|The Sombrero Galaxy|12.667|-11.62|Virgo|x|9|4|8.3|2|A small, bright, narrow streak with a round middle.
105|NGC 3379||10.797|12.58|Leo|x|4|4|9.3|3|A small, round spot with a bright middle. A second, fainter galaxy is close beside it.
106|NGC 4258||12.317|47.3|Canes Venatici|x|18|8|8.3|2|A long, soft oval with a bright middle.
107|NGC 6171||16.542|-13.05|Ophiuchus|g|10|10|8.1|3|A small, faint, round glow.
108|NGC 3556||11.192|55.67|Ursa Major|x|8|2|10|3|A faint, thin streak near the Big Dipper's bowl. The Owl Nebula is close by.
109|NGC 3992||11.96|53.38|Ursa Major|x|8|5|9.8|3|A faint oval close to a star in the Big Dipper's bowl.
110|NGC 205||0.673|41.68|Andromeda|x|17|10|8|3|A large, pale oval beside the Andromeda Galaxy. Its light is spread out, so it is harder to see than M32.`;
