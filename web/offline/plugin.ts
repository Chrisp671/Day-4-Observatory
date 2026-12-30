/** Names the build, in its page and in sw.js, and writes sw.js beside it: the name, the list of files to keep, then the worker. */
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
/** A version is named by every file in it, so that a change to any one of them is a new version. The page carries the name. */
export function nameBuild(dir: string): string {
  const page = join(dir, "index.html"), html = readFileSync(page, "utf8");
  const build = createHash("sha256").update(JSON.stringify(filesToKeep(dir))).digest("hex").slice(0, 20);
  if (html.split("</head>").length !== 2) throw new Error("The page has no one place for the name of the build.");
  writeFileSync(page, html.replace("</head>", `  <meta name="day4-build" content="${build}">\n</head>`));
  return build;
}
export const worker = (build: string, files: Record<string, string>): string =>
  `const BUILD = ${JSON.stringify(build)};\nconst FILES = ${JSON.stringify(files, null, 1)};\n${readFileSync(fileURLToPath(new URL("./sw.js", import.meta.url)), "utf8")}`;

export function offline() {
  return {
    name: "day4-offline",
    apply: "build" as const,
    writeBundle: { order: "post" as const, handler: ({ dir }: { dir?: string }) => { const build = nameBuild(dir!); writeFileSync(join(dir!, "sw.js"), worker(build, filesToKeep(dir!))); } },
  };
}
