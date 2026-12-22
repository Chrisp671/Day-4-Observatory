/**
 * THE FIRST SKY — where a visitor who has told us nothing is shown (DEC-073).
 *
 * The device knows its time zone and nothing else is asked of it, so the
 * first sky is a major city that keeps that clock. It is a guess, the page
 * says so ("Showing Chicago. Is that you?"), and it is never saved: only the
 * viewer's own choice is.
 *
 * Three steps, best first:
 *   1. ZONE_CITIES, a small table, so the common zones never flash a wrong sky.
 *   2. the most populous city of the zone, once the city list is in.
 *   3. the longitude the clock's offset implies, named by its coordinates,
 *      because it is a line on a map and not a town.
 */
import type { CityIndex } from "./cities";
import { cityLabel } from "./cities";
import type { Station } from "./location";

/** "zone|city, region, country|lat|lon", from the shipped GeoNames list; the
 * largest city of the zone, or the one the zone is named for where the
 * largest is in another country. */
const ZONE_CITIES: readonly string[] = [
  "America/New_York|New York City, New York, US|40.71|-74.01",
  "America/Chicago|Chicago, Illinois, US|41.85|-87.65",
  "America/Denver|Denver, Colorado, US|39.74|-104.98",
  "America/Los_Angeles|Los Angeles, California, US|34.05|-118.24",
  "America/Phoenix|Phoenix, Arizona, US|33.45|-112.07",
  "America/Anchorage|Anchorage, Alaska, US|61.22|-149.9",
  "Pacific/Honolulu|Honolulu, Hawaii, US|21.31|-157.86",
  "America/Detroit|Detroit, Michigan, US|42.33|-83.05",
  "America/Boise|Boise, Idaho, US|43.61|-116.2",
  "America/Indiana/Indianapolis|Indianapolis, Indiana, US|39.77|-86.16",
  "America/Kentucky/Louisville|Louisville, Kentucky, US|38.25|-85.76",
  "America/Puerto_Rico|San Juan, San Juan, PR|18.47|-66.11",
  "America/Toronto|Toronto, Ontario, CA|43.71|-79.4",
  "America/Vancouver|Vancouver, British Columbia, CA|49.25|-123.12",
  "America/Edmonton|Calgary, Alberta, CA|51.05|-114.08",
  "America/Winnipeg|Winnipeg, Manitoba, CA|49.88|-97.15",
  "America/Regina|Saskatoon, Saskatchewan, CA|52.13|-106.67",
  "America/Halifax|Halifax, Nova Scotia, CA|44.64|-63.58",
  "America/Moncton|Moncton, New Brunswick, CA|46.1|-64.8",
  "America/St_Johns|St. John's, Newfoundland and Labrador, CA|47.57|-52.71",
  "America/Mexico_City|Mexico City, Mexico City, MX|19.43|-99.13",
  "America/Tijuana|Tijuana, Baja California, MX|32.5|-117",
  "America/Monterrey|Monterrey, Nuevo León, MX|25.68|-100.32",
  "America/Cancun|Cancún, Quintana Roo, MX|21.17|-86.85",
  "America/Guatemala|Guatemala City, Guatemala, GT|14.64|-90.51",
  "America/Costa_Rica|San José, San José, CR|9.93|-84.08",
  "America/Panama|Panamá, Panamá, PA|8.99|-79.52",
  "America/Havana|Havana, Havana, CU|23.13|-82.38",
  "America/Jamaica|Kingston, Kingston, JM|18|-76.79",
  "America/Santo_Domingo|Santo Domingo, Nacional, DO|18.47|-69.89",
  "America/Bogota|Bogotá, Bogota D.C., CO|4.61|-74.08",
  "America/Lima|Lima, Lima Province, PE|-12.04|-77.03",
  "America/Caracas|Caracas, Distrito Federal, VE|10.49|-66.88",
  "America/La_Paz|La Paz, La Paz Department, BO|-16.5|-68.15",
  "America/Santiago|Santiago, Santiago Metropolitan, CL|-33.46|-70.65",
  "America/Argentina/Buenos_Aires|Buenos Aires, Buenos Aires F.D., AR|-34.61|-58.38",
  "America/Montevideo|Montevideo, Montevideo Department, UY|-34.9|-56.19",
  "America/Asuncion|Asunción, Asunción, PY|-25.29|-57.65",
  "America/Sao_Paulo|São Paulo, São Paulo, BR|-23.55|-46.64",
  "America/Bahia|Salvador, Bahia, BR|-12.98|-38.49",
  "America/Fortaleza|Fortaleza, Ceará, BR|-3.72|-38.54",
  "America/Recife|Recife, Pernambuco, BR|-8.05|-34.88",
  "America/Manaus|Manaus, Amazonas, BR|-3.1|-60.02",
  "Europe/London|London, England, GB|51.51|-0.13",
  "Europe/Dublin|Dublin, Leinster, IE|53.33|-6.25",
  "Europe/Lisbon|Lisbon, Lisbon, PT|38.73|-9.15",
  "Europe/Madrid|Madrid, Madrid, ES|40.42|-3.7",
  "Europe/Paris|Paris, Île-de-France, FR|48.85|2.35",
  "Europe/Brussels|Brussels, Brussels Capital, BE|50.85|4.35",
  "Europe/Amsterdam|Amsterdam, North Holland, NL|52.37|4.89",
  "Europe/Berlin|Berlin, State of Berlin, DE|52.52|13.41",
  "Europe/Zurich|Zürich, Zurich, CH|47.37|8.55",
  "Europe/Vienna|Vienna, State of Vienna, AT|48.21|16.37",
  "Europe/Rome|Rome, Lazio, IT|41.89|12.51",
  "Europe/Copenhagen|Copenhagen, Capital Region, DK|55.68|12.57",
  "Europe/Oslo|Oslo, Oslo, NO|59.91|10.75",
  "Europe/Stockholm|Stockholm, Stockholm, SE|59.33|18.07",
  "Europe/Helsinki|Helsinki, Uusimaa, FI|60.17|24.94",
  "Europe/Warsaw|Warsaw, Mazovia, PL|52.23|21.01",
  "Europe/Prague|Prague, Prague, CZ|50.09|14.42",
  "Europe/Budapest|Budapest, Budapest, HU|47.5|19.04",
  "Europe/Bucharest|Bucharest, București, RO|44.43|26.11",
  "Europe/Sofia|Sofia, Sofia-Capital, BG|42.7|23.32",
  "Europe/Belgrade|Belgrade, Central Serbia, RS|44.8|20.47",
  "Europe/Zagreb|Zagreb, Zagreb, HR|45.81|15.98",
  "Europe/Athens|Athens, Attica, GR|37.98|23.73",
  "Europe/Istanbul|Istanbul, Istanbul, TR|41.01|28.95",
  "Europe/Kyiv|Kyiv, Kyiv City, UA|50.46|30.52",
  "Europe/Moscow|Moscow, Moscow, RU|55.75|37.62",
  "Atlantic/Reykjavik|Reykjavík, Capital Region, IS|64.14|-21.89",
  "Africa/Cairo|Cairo, Cairo, EG|30.06|31.25",
  "Africa/Casablanca|Casablanca, Casablanca-Settat, MA|33.59|-7.61",
  "Africa/Algiers|Algiers, Algiers, DZ|36.73|3.09",
  "Africa/Lagos|Lagos, Lagos, NG|6.45|3.4",
  "Africa/Accra|Accra, Greater Accra, GH|5.56|-0.2",
  "Africa/Nairobi|Nairobi, Nairobi County, KE|-1.28|36.82",
  "Africa/Addis_Ababa|Addis Ababa, Addis Ababa, ET|9.03|38.75",
  "Africa/Kampala|Kampala, Central Region, UG|0.32|32.58",
  "Africa/Kinshasa|Kinshasa, Kinshasa, CD|-4.33|15.31",
  "Africa/Harare|Harare, Harare, ZW|-17.83|31.05",
  "Africa/Johannesburg|Johannesburg, Gauteng, ZA|-26.2|28.04",
  "Asia/Jerusalem|Jerusalem, Jerusalem, IL|31.77|35.22",
  "Asia/Beirut|Beirut, Beyrouth, LB|33.89|35.5",
  "Asia/Amman|Amman, Amman, JO|31.96|35.95",
  "Asia/Riyadh|Riyadh, Riyadh Region, SA|24.69|46.72",
  "Asia/Dubai|Dubai, Dubai, AE|25.08|55.31",
  "Asia/Tehran|Tehran, Tehran, IR|35.69|51.42",
  "Asia/Karachi|Karachi, Sindh, PK|24.86|67.01",
  "Asia/Kolkata|Mumbai, Maharashtra, IN|19.07|72.88",
  "Asia/Colombo|Colombo, Western Province, LK|6.94|79.85",
  "Asia/Kathmandu|Kathmandu, Bagmati Province, NP|27.7|85.32",
  "Asia/Dhaka|Dhaka, Dhaka Division, BD|23.71|90.41",
  "Asia/Yangon|Yangon, Yangon, MM|16.81|96.16",
  "Asia/Bangkok|Bangkok, Bangkok, TH|13.75|100.5",
  "Asia/Ho_Chi_Minh|Ho Chi Minh City, Ho Chi Minh City (HCMC), VN|10.82|106.63",
  "Asia/Jakarta|Jakarta, Jakarta, ID|-6.21|106.85",
  "Asia/Kuala_Lumpur|Kuala Lumpur, Kuala Lumpur, MY|3.14|101.69",
  "Asia/Singapore|Singapore, SG|1.29|103.85",
  "Asia/Manila|Manila, National Capital Region, PH|14.6|120.98",
  "Asia/Hong_Kong|Hong Kong, HK|22.28|114.18",
  "Asia/Shanghai|Shanghai, Shanghai, CN|31.22|121.46",
  "Asia/Taipei|Taipei, Taiwan, TW|25.05|121.53",
  "Asia/Seoul|Seoul, Seoul, KR|37.57|126.98",
  "Asia/Tokyo|Tokyo, Tokyo, JP|35.69|139.69",
  "Australia/Sydney|Sydney, New South Wales, AU|-33.87|151.21",
  "Australia/Melbourne|Melbourne, Victoria, AU|-37.81|144.96",
  "Australia/Brisbane|Brisbane, Queensland, AU|-27.47|153.03",
  "Australia/Perth|Perth, Western Australia, AU|-31.95|115.86",
  "Australia/Adelaide|Adelaide, South Australia, AU|-34.93|138.6",
  "Australia/Darwin|Darwin, Northern Territory, AU|-12.46|130.84",
  "Australia/Hobart|Hobart, Tasmania, AU|-42.88|147.33",
  "Pacific/Auckland|Auckland, Auckland, NZ|-36.85|174.76",
  "Pacific/Fiji|Nasinu, Central, FJ|-18.07|178.51",
  // The small US zones, each by the town it is named for (tz database places).
  "America/Juneau|Juneau, Alaska, US|58.3|-134.42",
  "America/Sitka|Sitka, Alaska, US|57.05|-135.33",
  "America/Nome|Nome, Alaska, US|64.5|-165.41",
  "America/Yakutat|Yakutat, Alaska, US|59.55|-139.73",
  "America/Metlakatla|Metlakatla, Alaska, US|55.13|-131.57",
  "America/Adak|Adak, Alaska, US|51.88|-176.66",
  "America/Menominee|Menominee, Michigan, US|45.11|-87.61",
  "America/Indiana/Knox|Knox, Indiana, US|41.3|-86.62",
  "America/Indiana/Marengo|Marengo, Indiana, US|38.37|-86.34",
  "America/Indiana/Petersburg|Petersburg, Indiana, US|38.49|-87.28",
  "America/Indiana/Tell_City|Tell City, Indiana, US|37.95|-86.77",
  "America/Indiana/Vevay|Vevay, Indiana, US|38.75|-85.07",
  "America/Indiana/Vincennes|Vincennes, Indiana, US|38.68|-87.53",
  "America/Indiana/Winamac|Winamac, Indiana, US|41.05|-86.6",
  "America/Kentucky/Monticello|Monticello, Kentucky, US|36.83|-84.85",
  "America/North_Dakota/Beulah|Beulah, North Dakota, US|47.26|-101.78",
  "America/North_Dakota/Center|Center, North Dakota, US|47.12|-101.3",
  "America/North_Dakota/New_Salem|New Salem, North Dakota, US|46.85|-101.41",
];

/** Older names a browser may still report, and the name the tables use. */
const ALIASES: Readonly<Record<string, string>> = {
  "US/Eastern": "America/New_York", "US/Central": "America/Chicago",
  "US/Mountain": "America/Denver", "US/Pacific": "America/Los_Angeles",
  "US/Arizona": "America/Phoenix", "US/Alaska": "America/Anchorage",
  "US/Hawaii": "Pacific/Honolulu", "US/Michigan": "America/Detroit",
  "US/Aleutian": "America/Adak", "US/Indiana-Starke": "America/Indiana/Knox",
  "US/East-Indiana": "America/Indiana/Indianapolis",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Fort_Wayne": "America/Indiana/Indianapolis",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Knox_IN": "America/Indiana/Knox",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Montreal": "America/Toronto", "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon", "Asia/Tel_Aviv": "Asia/Jerusalem",
  "Europe/Kiev": "Europe/Kyiv", "Pacific/Johnston": "Pacific/Honolulu",
};

const canonical = (zone: string): string => ALIASES[zone] ?? zone;

/** The city the table gives this zone, on the device's own zone name; else null. */
function tableCity(zone: string): Station | null {
  const key = `${canonical(zone)}|`;
  const row = ZONE_CITIES.find((r) => r.startsWith(key));
  if (row === undefined) return null;
  const [, city = "", lat, lon] = row.split("|");
  return { lat: Number(lat), lon: Number(lon), tz: zone, city };
}

/** Mid-northern, as most visitors are; the banner names it by coordinates. */
const FALLBACK_LATITUDE_DEG = 40;

/** The first guess, at once: the zone's city, or the clock's own longitude. */
export function guessStation(zone: string | undefined, offsetHours: number): Station {
  const city = zone === undefined ? null : tableCity(zone);
  if (city !== null) return city;
  // Zones run to UTC+14, past the date line: bring the longitude back round.
  const lon = ((offsetHours * 15 + 180) % 360 + 360) % 360 - 180;
  return { lat: FALLBACK_LATITUDE_DEG, lon };
}

/** A better guess once the list is in, or null when the first one stands. */
export function refineGuess(guess: Station, zone: string | undefined, cities: CityIndex): Station | null {
  if (guess.city !== undefined || zone === undefined) return null;
  const c = cities.largestIn(canonical(zone));
  return c === null ? null : { lat: c.lat, lon: c.lon, tz: zone, city: cityLabel(c) };
}

/** The device's IANA zone, or undefined where the browser will not say. */
export function deviceZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** "Showing Chicago. Is that you?" */
export function guessWords(place: string): string {
  return `Showing ${place}. Is that you?`;
}

export const LOCATING_WORDS = "Finding where you are…";

/** Why the browser gave no location, and what to do instead. `code` is the
 * GeolocationPositionError's; null when there is no geolocation at all. */
export function locateFailure(code: number | null): string {
  if (code === 1) {
    return "Your browser is not sharing your location with this page. Choose a city instead.";
  }
  if (code === 3) return "Finding you took too long. Try again, or choose a city.";
  return "Your location could not be found on this device. Choose a city instead.";
}

/* ————— the invitation: one plan a minute, not one a tick (DEC-073) ————— */

/** Changes only when the evening's plan may: a new minute, or a new place. */
export function planKey(at: number, s: Station): string {
  return `${Math.floor(at / 60_000)}|${s.lat}|${s.lon}|${s.tz ?? ""}`;
}
