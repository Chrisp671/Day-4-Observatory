/** ZIP codes in the city search (DEC-077): the lookup, the words, and a file that is not trusted. */
import { describe, expect, it } from "vitest";
import { answerZip, loadZips, MAX_ZIP_CHARS, parseZips, zipTyped, type ZipIndex } from "./zips";

const { readFileSync } = await import("node:fs" as string) as { readFileSync(path: URL, encoding: "utf8"): string };
const text = readFileSync(new URL("../../public/zips/zips.txt", import.meta.url), "utf8");
const served = (body: string, status = 200, length = "0") => async () => new Response(body, { status, headers: { "content-length": length } });
const shipped = parseZips(text) as ZipIndex;

describe("the shipped list", () => {
  it("passes its own check and holds every ZIP", () => expect(shipped.size).toBe(41_197));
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
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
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
  const good = { head: "day4-zips 1\nx", zones: "America/Chicago", areas: "Texas|0", places: "Fort Worth|0", zips: "76133|0|3265|-9738" };
  const file = (change: Partial<typeof good> = {}) => Object.values({ ...good, ...change }).join("\0");
  it("takes a good one", () => expect(parseZips(file())!.find("76133")!.name).toBe("Fort Worth"));
  it.each([
    ["another format", file({ head: "day4-zips 2\nx" })], ["a head with no credit", file({ head: "day4-zips 1" })],
    ["a section too many", `${file()}\0x`], ["a section too few", "day4-zips 1\nx\0America/Chicago"], ["a web page", "<!doctype html>"], ["nothing", ""],
    ["an unknown zone", file({ zones: "Mars/Base" })], ["a control character", file({ places: "Fort\u0007|0" })], ["an empty name", file({ places: "|0" })],
    ["an index past the end", file({ zips: "76133|1|3265|-9738" })], ["a latitude off the globe", file({ zips: "76133|0|9001|-9738" })],
    ["a short ZIP", file({ zips: "7613|0|3265|-9738" })], ["one ZIP twice", file({ zips: "76133|0|3265|-9738\n76133|0|3265|-9738" })],
    ["ZIPs out of order", file({ zips: "76133|0|3265|-9738\n76132|0|3265|-9738" })], ["a longitude off the globe", file({ zips: "76133|0|3265|-18001" })],
    ["a minus where none belongs", file({ zips: "76133|-0|3265|-9738" })], ["a number too long", file({ zips: "76133|0|003265|-9738" })],
    ["a blank last line", file({ zips: "76133|0|3265|-9738\n" })], ["a missing number", file({ zips: "76133|0||-9738" })],
    ["a part too many", file({ zips: "76133|0|3265|-9738|x" })], ["more than the limit", file() + " ".repeat(MAX_ZIP_CHARS)],
  ])("refuses %s", (_, bad) => expect(parseZips(bad)).toBeNull());
  it("resolves to null, never throws, when the file cannot be had", async () => {
    expect(await loadZips("z", served(file()))).not.toBeNull();
    for (const get of [served("", 404), served("not it"), served(file(), 200, "9000000"), async () => { throw new Error("offline"); }]) {
      expect(await loadZips("z", get)).toBeNull();
    }
  });
  it("stops reading a body that never ends, though it declared no length", async () => {
    let sent = 0, stopped = false;
    const endless = new ReadableStream<Uint8Array<ArrayBuffer>>({
      pull(c) { sent++; c.enqueue(new Uint8Array(500_000).fill(48)); },
      cancel() { stopped = true; },
    });
    expect(await loadZips("z", async () => new Response(endless))).toBeNull();
    expect(stopped).toBe(true);
    expect(sent).toBeLessThan(12);
  });
  it("is never unpacked in the page: WebKit crashes doing it", () => {
    const source = readFileSync(new URL("./zips.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(source).not.toMatch(/DecompressionStream/);
  });
});
