// The copy of the app kept on this device, so it opens with no signal (DEC-096).
//
// The build writes FILES in front of this: every file the app needs, and the
// SHA-256 of each. A file is stored under its hash, so an update fetches only
// what changed, a copy cut short is taken up where it stopped, and two versions
// never overwrite each other. The browser itself refuses a file whose bytes do
// not match. Nothing about the visitor is ever put here.
/* global self, caches, fetch, FILES */
const STORE = "day4-observatory"; // the address is shared with other projects: only this is ever touched
const HOME = "index.html";
/** How long to wait on a poor signal before opening the kept copy. */
const PATIENCE_MS = 4000;
const at = (path) => new URL(path, self.registration.scope).href;
const key = (path) => `${at(path)}?${encodeURIComponent(FILES[path])}`;
const has = (path) => Object.hasOwn(FILES, path);

/** Fetch whatever is not here yet. True when the whole app is. */
let keeping = null;
function keep() {
  keeping ??= (async () => {
    const store = await caches.open(STORE);
    const here = new Set((await store.keys()).map((r) => r.url));
    const wanted = Object.keys(FILES).filter((path) => !here.has(key(path)));
    let whole = true;
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let path; (path = wanted.shift()) !== undefined;) {
        try {
          const got = await fetch(at(path), { cache: "no-cache", integrity: `sha256-${FILES[path]}`, signal: AbortSignal.timeout(120_000) });
          if (!got.ok) throw new Error(String(got.status));
          await store.put(key(path), got);
        } catch {
          whole = false;
          wanted.length = 0; // the signal has gone; the next visit carries on
        }
      }
    }));
    return whole;
  })().finally(() => { keeping = null; });
  return keeping;
}
const kept = async (path) => (await caches.open(STORE)).match(key(path), { ignoreVary: true });

self.addEventListener("install", (e) => e.waitUntil(keep().then((whole) => {
  if (!whole) throw new Error("the copy is not whole yet");
  return self.skipWaiting();
})));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  const store = await caches.open(STORE), mine = new Set(Object.keys(FILES).map(key));
  for (const r of await store.keys()) if (!mine.has(r.url)) await store.delete(r);
})()));
const inside = (url) => (url.startsWith(self.registration.scope) ? url.slice(self.registration.scope.length) : "");
/** A page asks whether it is safe to go out of range, and says which code it runs.
 * Only the copy of that same version answers, and it first takes charge of the
 * page, which may be carried out still open. Any other stays silent: the page
 * asks again when its own version has come. The code alone does not settle it,
 * for a new version may change only the page. */
self.addEventListener("message", (e) => {
  const running = e.data?.keep;
  if (typeof running !== "string" || !has(inside(running))) return;
  e.waitUntil((async () => {
    if (await isNewerPage(e.source?.id)) return;
    const whole = await keep().catch(() => false);
    if (whole) await self.clients.claim();
    e.ports[0]?.postMessage(whole);
  })().catch(() => e.ports[0]?.postMessage(false)));
});

/** Pages opened on a newer version than this one: their files are not the ones kept here.
 * Written down, because a browser stops an idle worker and all it remembers. Newer
 * than which version is part of the note, so the next version is not misled by it,
 * and clears it away with the old files. */
const note = (client) => at(`newer-than/${encodeURIComponent(FILES[HOME])}/${client}`);
const noteNewer = async (client) => (await caches.open(STORE)).put(note(client), new Response(""));
const isNewerPage = async (client) => (await (await caches.open(STORE)).match(note(client))) !== undefined;

/** The page as it is on the web now, and whether that is newer. A newer one is
 * given only once its code has come too, so a weak signal cannot leave it blank. */
async function live(request, mine, signal) {
  const page = await fetch(request, { signal });
  if (!page.ok) throw new Error(String(page.status));
  const text = await page.clone().text();
  if (text === await mine.clone().text()) return { page, isNewer: false };
  const code = [...text.matchAll(/(?:src|href)="\.\/(assets\/[\w./-]+\.(?:js|css))"/g)].map((m) => m[1]).filter((path) => !has(path));
  await Promise.all(code.map(async (path) => {
    const got = await fetch(at(path), { signal });
    if (!got.ok) throw new Error(String(got.status));
    await got.blob();
  }));
  return { page, isNewer: true };
}
async function open(e) {
  const mine = await kept(HOME);
  if (mine === undefined) return fetch(e.request);
  // Given up means stopped: a request left hanging holds up the next visit's.
  const patience = new AbortController(), timer = setTimeout(() => patience.abort(), PATIENCE_MS);
  try {
    const { page, isNewer } = await live(e.request, mine, patience.signal);
    if (isNewer) await noteNewer(e.resultingClientId);
    return page;
  } catch {
    return mine;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("fetch", (e) => {
  const { request } = e, scope = self.registration.scope;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  const url = new URL(request.url), path = url.pathname.slice(new URL(scope).pathname.length);
  if (request.mode === "navigate") {
    if (path === "" || path === HOME) e.respondWith(open(e));
  } else if (has(path) && url.search === "") {
    e.respondWith((async () => ((await isNewerPage(e.clientId)) ? undefined : await kept(path)) ?? fetch(request))());
  }
});
