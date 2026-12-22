/** ZIP codes in the city search (DEC-077): the lookup, the words, and a file that is not trusted. */
import { describe, expect, it } from "vitest";
import { answerZip, loadZips, MAX_ZIP_BYTES, parseZips, zipTyped, type ZipIndex } from "./zips";

const { readFileSync } = await import("node:fs" as string) as { readFileSync(path: URL): Uint8Array<ArrayBuffer>; readFileSync(path: URL, encoding: "utf8"): string };
const packed = new Uint8Array(readFileSync(new URL("../../public/zips/zips.bin", import.meta.url)));
const served = (body: Uint8Array<ArrayBuffer> | string, status = 200, length = "0") => async () => new Response(body, { status, headers: { "content-length": length } });
const gzip = async (text: string) => new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
const shipped = await loadZips("zips.bin", served(packed)) as ZipIndex;

describe("the shipped list", () => {
  it("unpacks, passes its own check and holds every ZIP", () => expect(shipped.size).toBe(41_197));
  it.each([
    ["76133", "Fort Worth", "Texas", "America/Chicago", 32.65, -97.38],
    ["79901", "El Paso", "Texas", "America/Denver", 31.76, -106.48],
    ["32501", "Pensacola", "Florida", "America/Chicago", 30.42, -87.22],
    ["02134", "Allston", "Massachusetts", "America/New_York", 42.35, -71.13],
    ["00901", "San Juan", "Puerto Rico", "America/Puerto_Rico", 18.47, -66.11],
    ["96910", "Hagatna", "Guam", "Pacific/Guam", 13.45, 144.75],
  ])("knows %s", (zip, name, region, tz, lat, lon) => {
    expect(shipped.find(zip)).toEqual({ name, region, country: "US", tz, lat, lon });
  });
  it("has the SHA-256 its credit records", async () => {
    const credit = readFileSync(new URL("../../public/zips/ATTRIBUTION.md", import.meta.url), "utf8");
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", packed))].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(credit).toContain(hash);
  });
});

describe("what was typed", () => {
  it("knows a ZIP, the start of one, and ZIP+4, and leaves names and airports alone", () => {
    expect(zipTyped(" 76133 ")).toEqual({ zip: "76133", whole: true });
    expect(zipTyped("76133-1234")).toEqual({ zip: "76133", whole: true });
    expect(zipTyped("761")).toEqual({ zip: "761", whole: false });
    for (const q of ["", "Dallas", "DFW", "761333", "7613a", "32.65"]) expect(zipTyped(q)).toBeNull();
  });
  it("answers each case in plain words, and never calls half a ZIP wrong", () => {
    const say = (q: string, z: Parameters<typeof answerZip>[1]) => answerZip(zipTyped(q)!, z);
    expect(say("76133", shipped)).toMatchObject({ zip: "76133", city: { name: "Fort Worth" } });
    expect(say("761", shipped)).toEqual({ note: "Keep typing: a ZIP code has five digits." });
    expect(say("00000", shipped)).toEqual({ note: "No US ZIP code 00000. Try a city name instead." });
    expect(say("76133", "loading")).toEqual({ note: "Looking up that ZIP code…" });
    expect(say("76133", "failed")).toMatchObject({ note: expect.stringMatching(/could not be loaded/) });
  });
});

describe("a file that is not what it should be", () => {
  const good = { format: 1, source: "x", zones: ["America/Chicago"], areas: ["Texas|0"], places: ["Fort Worth|0"], zips: ["76133|0|3265|-9738"] };
  it("takes a good one", () => expect(parseZips(good)!.find("76133")!.name).toBe("Fort Worth"));
  it.each([
    ["another format", { format: 2 }], ["a field too many", { extra: 1 }], ["an unknown zone", { zones: ["Mars/Base"] }],
    ["a control character", { places: ["Fort\u0007|0"] }], ["an empty name", { places: ["|0"] }], ["an index past the end", { zips: ["76133|1|3265|-9738"] }],
    ["a latitude off the globe", { zips: ["76133|0|9001|-9738"] }], ["a short ZIP", { zips: ["7613|0|3265|-9738"] }],
    ["one ZIP twice", { zips: ["76133|0|3265|-9738", "76133|0|3265|-9738"] }], ["a part too many", { zips: ["76133|0|3265|-9738|x"] }],
    ["a row that is not text", { zips: [76133] }], ["no list", { zips: "76133" }],
  ])("refuses %s", (_, change) => expect(parseZips({ ...good, ...change })).toBeNull());
  it("resolves to null, never throws, when the file cannot be had", async () => {
    const body = await gzip(JSON.stringify(good));
    expect(await loadZips("z", served(body))).not.toBeNull();
    const bomb = await gzip(`{"x":"${" ".repeat(MAX_ZIP_BYTES)}"}`);
    expect(bomb.length).toBeLessThan(10_000);
    for (const get of [
      served("", 404), served("not packed"), served(await gzip("{")), served(body.slice(0, 60)), served(body, 200, "9000000"), served(bomb),
      async () => { throw new Error("offline"); },
    ]) expect(await loadZips("z", get)).toBeNull();
  });
});
