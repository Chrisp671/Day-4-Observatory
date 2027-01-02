// The copy of the app kept on this device, so it opens with no signal (DEC-096).
//
// The build writes two things in front of this: BUILD, the name of this version,
// which its page carries too, and FILES, every file the app needs with the
// SHA-256 of each. A file is stored under its hash, so an update fetches only
// what changed, a copy cut short is taken up where it stopped, and two versions
// never overwrite each other. The browser itself refuses a file whose bytes do
// not match. Nothing about the visitor is ever put here.
//
// A page is given the files of its own version and no other, and those are kept
// for as long as it is open. So the version of each open page is written down,
// beside the list of files of each version: a browser stops an idle worker, and
// all it remembers with it.
/* global self, caches, fetch, BUILD, FILES */
const STORE = "day4-observatory"; // the address is shared with other projects: only this is ever touched
const HOME = "index.html";
/** How long to wait on a poor signal before opening the kept copy. */
const PATIENCE_MS = 4000;
const at = (path) => new URL(path, self.registration.scope).href;
const key = (path, files = FILES) => `${at(path)}?${encodeURIComponent(files[path])}`;
const has = (path, files = FILES) => Object.hasOwn(files, path);
const open = () => caches.open(STORE);

/** A file from the web, and only if it is the very one this version was built with. */
async function bring(path, files = FILES) {
  const got = await fetch(at(path), { cache: "no-cache", integrity: `sha256-${files[path]}`, signal: AbortSignal.timeout(120_000) });
  if (!got.ok) throw new Error(String(got.status));
  return got;
}

/** Fetch whatever is not here yet. True when the whole app is. */
let keeping = null;
function keep() {
  keeping ??= (async () => {
    const store = await open();
    const here = new Set((await store.keys()).map((r) => r.url));
    const wanted = Object.keys(FILES).filter((path) => !here.has(key(path)));
    let whole = true;
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let path; (path = wanted.shift()) !== undefined;) {
        try {
          await store.put(key(path), await bring(path));
          // A private window in Safari's engine can take a file and not keep it: look, and stop rather than fetch them all for nothing.
          if (await store.match(key(path)) === undefined) throw new Error("not kept");
        } catch {
          whole = false;
          wanted.length = 0; // the signal has gone; the next visit carries on
        }
      }
    }));
    if (whole) await store.put(listOf(BUILD), new Response(JSON.stringify(FILES)));
    return whole;
  })().finally(() => { keeping = null; });
  return keeping;
}
const kept = async (path, files = FILES) => (await open()).match(key(path, files), { ignoreVary: true });

/** The files of a version, if a whole copy of it was ever made here. */
const listOf = (build) => at(`version/${encodeURIComponent(build)}`);
const filesOf = async (build) => (build === BUILD ? FILES : (await (await open()).match(listOf(build)))?.json());
/** Which version an open page is, and when that was noted. */
const noteOf = (client) => at(`page/${client}`);
const note = async (client, build) => { if (client) await (await open()).put(noteOf(client), new Response(JSON.stringify([build, Date.now()]))); };
const buildOf = async (client) => (await (await (await open()).match(noteOf(client)))?.json())?.[0];

self.addEventListener("install", (e) => e.waitUntil(keep().then((whole) => {
  if (!whole) throw new Error("the copy is not whole yet");
  return self.skipWaiting();
})));
/** Clear away the versions no open page is running. */
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  const store = await open(), stay = new Set([listOf(BUILD), ...Object.keys(FILES).map((path) => key(path))]);
  const here = new Set((await self.clients.matchAll({ type: "window", includeUncontrolled: true })).map((c) => noteOf(c.id)));
  const all = await store.keys();
  for (const r of all.filter((r) => r.url.startsWith(noteOf("")))) {
    const [build, when] = await (await store.match(r)).json();
    // A page still on its way is not among the clients yet.
    if (!here.has(r.url) && Date.now() - when > 60_000) continue;
    const files = await filesOf(build);
    for (const url of [r.url, listOf(build), ...Object.keys(files ?? {}).map((path) => key(path, files))]) stay.add(url);
  }
  for (const r of all) if (!stay.has(r.url)) await store.delete(r);
})()));

/** A page says which version it is, and asks whether it is safe to go out of
 * range. Yes only when every file of that very version is here, and the page is
 * in this worker's charge, for it may be carried out still open. Null when that
 * version has not come yet: the page asks again when its worker has. */
async function answer(client, build) {
  await note(client, build);
  if (build === BUILD) {
    if (!await keep()) return false;
  } else {
    const files = await filesOf(build);
    if (files === undefined) return null;
    const here = new Set((await (await open()).keys()).map((r) => r.url));
    if (!Object.keys(files).every((path) => here.has(key(path, files)))) return false;
  }
  await self.clients.claim();
  return true;
}
self.addEventListener("message", (e) => {
  if (typeof e.data?.build !== "string") return;
  e.waitUntil(answer(e.source?.id, e.data.build).catch(() => false).then((said) => e.ports[0]?.postMessage(said)));
});

/** The page as it is on the web now, and its version. One that is not this
 * version is given only once its code has come too, so a weak signal cannot
 * leave it blank. */
async function live(request, signal) {
  const page = await fetch(request, { signal });
  if (!page.ok) throw new Error(String(page.status));
  const text = await page.clone().text(), build = /<meta name="day4-build" content="([^"]*)">/.exec(text)?.[1] ?? "";
  if (build !== BUILD) {
    const code = [...text.matchAll(/(?:src|href)="\.\/(assets\/[\w./-]+\.(?:js|css))"/g)].map((m) => m[1]).filter((path) => !has(path));
    await Promise.all(code.map(async (path) => {
      const got = await fetch(at(path), { signal });
      if (!got.ok) throw new Error(String(got.status));
      await got.blob();
    }));
  }
  return { page, build };
}
async function visit(e) {
  const mine = await kept(HOME);
  if (mine === undefined) return fetch(e.request);
  // Given up means stopped: a request left hanging holds up the next visit's.
  const patience = new AbortController(), timer = setTimeout(() => patience.abort(), PATIENCE_MS);
  try {
    const { page, build } = await live(e.request, patience.signal);
    await note(e.resultingClientId, build);
    return page;
  } catch {
    await note(e.resultingClientId, BUILD).catch(() => {});
    return mine;
  } finally {
    clearTimeout(timer);
  }
}
/** A file for a page: from the copy of the page's own version. One the phone has cleared is
 * fetched and kept again, if the web still has that very file; another version's is refused. */
async function file(request, path, client) {
  const build = await buildOf(client);
  const files = build === undefined ? undefined : await filesOf(build);
  if (files !== undefined) {
    if (!has(path, files)) return fetch(request);
    const mine = await kept(path, files);
    if (mine !== undefined) return mine;
    try {
      const got = await bring(path, files);
      await (await open()).put(key(path, files), got.clone()).catch(() => {}); // a full phone still gets its file
      return got;
    } catch {
      return Response.error();
    }
  }
  if (!has(path)) return fetch(request);
  // A version not known here. The name of a file of code says which bytes it holds; of any other, ask the web first.
  if (path.startsWith("assets/")) return (await kept(path)) ?? fetch(request);
  return build === undefined ? fetch(request).catch(async () => (await kept(path)) ?? Response.error()) : fetch(request);
}

self.addEventListener("fetch", (e) => {
  const { request } = e, scope = self.registration.scope;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  const url = new URL(request.url), path = url.pathname.slice(new URL(scope).pathname.length);
  if (request.mode === "navigate") {
    if (path === "" || path === HOME) e.respondWith(visit(e));
  } else if (url.search === "" && path !== "sw.js") {
    e.respondWith(file(request, path, e.clientId));
  }
});
