/** Writes sw.js beside the built page: the list of files to keep, then the worker. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Not needed to run the app: pictures only other sites and the installer read, notes, and the worker itself. */
const LEAVE = /(^|\/)(sw\.js|share\.jpg|day4-logo-dark\.png|icon-(maskable-)?512\.png|icon-maskable-192\.png)$|\.md$/;
/** A visitor's data plan pays for this. Raise it on purpose, never by accident. */
const MOST_BYTES = 4_000_000;

export function filesToKeep(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  let bytes = 0;
  const names = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name).slice(join(dir, "/").length).replaceAll("\\", "/"));
  for (const name of names.sort()) {
    if (LEAVE.test(name)) continue;
    const body = readFileSync(join(dir, name));
    bytes += body.length;
    files[name] = createHash("sha256").update(body).digest("base64");
  }
  if (bytes > MOST_BYTES) throw new Error(`The copy kept on a phone would be ${bytes} bytes; the most is ${MOST_BYTES}.`);
  return files;
}
export const worker = (files: Record<string, string>): string =>
  `const FILES = ${JSON.stringify(files, null, 1)};\n${readFileSync(fileURLToPath(new URL("./sw.js", import.meta.url)), "utf8")}`;

export function offline() {
  return {
    name: "day4-offline",
    apply: "build" as const,
    writeBundle: { order: "post" as const, handler: ({ dir }: { dir?: string }) => { writeFileSync(join(dir!, "sw.js"), worker(filesToKeep(dir!))); } },
  };
}
