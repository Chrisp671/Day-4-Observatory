/**
 * The copy kept on this device (DEC-096), as the page sees it: ask for it once
 * the page has finished loading, and say in plain words whether it is there.
 * The keeping itself is the worker's, `web/offline/sw.js`.
 */
export type Copy = "saving" | "kept" | "not yet" | "cannot";

/** What a visitor is told. Only "kept" promises anything. */
export const COPY_WORDS: Readonly<Record<Copy, readonly string[]>> = {
  saving: ["Saving the app to this device, so it will open where there is no signal. This takes a minute."],
  kept: [
    "Ready. The app is saved on this device and will open where there is no signal.",
    "A phone may clear it if you do not open it for a week or more. To keep it, add Day4 to your Home Screen, then open it from there while you still have a signal, and wait until this page says Ready there too.",
  ],
  "not yet": ["Not saved yet. Before you go out, open the app where the signal is good, and wait until this page says it is saved."],
  cannot: ["This browser cannot save the app, so it needs a signal to open."],
};

/** Longest the first copy is said to be on its way. */
const LONG_MS = 180_000;
/** How long to wait before trying again by itself, and then to leave it until the signal or the visitor is back. */
const AGAIN_MS = [10_000, 30_000, 60_000, 120_000, 240_000];

export function keepCopy(win: Window & typeof globalThis, changed: () => void): () => Copy {
  let copy: Copy = "saving";
  const say = (to: Copy): void => { if (copy !== to) { copy = to; changed(); } };
  const workers = win.navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (workers === undefined) return () => "cannot";
  let trying = false, back = false, tries = 0, soon: number | undefined;
  /** Not here: try again in a while, for a signal can go and return and no one is told. */
  const later = (): void => {
    const wait = AGAIN_MS[tries];
    if (trying || soon !== undefined || copy === "kept" || copy === "saving" || wait === undefined) return;
    soon = win.setTimeout(() => { soon = undefined; if (copy === "kept") return; tries++; go(); }, wait);
  };
  const slow = win.setTimeout(() => { if (copy === "saving") { say("not yet"); later(); } }, LONG_MS);
  /** Which version this page is: the build writes it in. */
  const build = win.document.querySelector<HTMLMetaElement>('meta[name="day4-build"]')?.content ?? "";
  // The worker looks, and fetches anything the phone has cleared since.
  const ask = (worker: ServiceWorker | null): void => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => {
      // This version's own copy has still to come. The first wait for it is timed; after an answer, nothing is known to be on its way.
      if (e.data === null) { if (copy === "kept") { say("not yet"); later(); } return; }
      win.clearTimeout(slow);
      say(e.data === true ? "kept" : "not yet");
      later();
    };
    worker?.postMessage({ build }, [port2]);
  };
  workers.addEventListener("controllerchange", () => ask(workers.controller));
  /** One try. True once a whole new copy has come, and its worker has been asked. */
  const start = async (): Promise<boolean> => {
    // A copy from before answers for itself: looking for a newer one can hang on a poor signal.
    const before = (await workers.getRegistration().catch(() => undefined))?.active ?? null;
    if (before !== null) ask(before);
    let found: ServiceWorkerRegistration;
    try {
      found = await workers.register("./sw.js");
    } catch (e) { // Refused, as in a private window; or the signal went, which is a TypeError.
      if (before === null) say((e as Error)?.name === "TypeError" ? "not yet" : "cannot");
      else if (copy === "saving") say("not yet");
      return false;
    }
    const coming = found.installing;
    if (!coming) {
      if (before === null && found.active) ask(found.active);
      return false;
    }
    // It gives up for good if the signal goes part way. What it had is kept, and the next try carries on from there.
    while (coming.state === "installing" || coming.state === "installed") await new Promise((ok) => coming.addEventListener("statechange", ok, { once: true }));
    if (coming.state !== "redundant") { ask(coming); return true; } // WebKit can leave it "activating", and it answers all the same
    if (copy === "saving") say("not yet");
    return false;
  };
  const go = (): void => {
    trying = true;
    back = false;
    win.clearTimeout(soon);
    soon = undefined;
    void start().catch(() => { say("not yet"); return false; }).then((came) => {
      trying = false;
      if (came) return;
      if (back) again();
      later();
    });
  };
  // The signal is back, or the app is: a phone can keep one page open for days.
  const again = (): void => {
    back = trying; // it may be back before the browser has given up
    if (trying || copy === "kept" || copy === "saving") return;
    tries = 0;
    go();
  };
  win.addEventListener("online", again);
  win.document.addEventListener("visibilitychange", () => { if (win.document.visibilityState === "visible") again(); });
  if (win.document.readyState === "complete") go(); else win.addEventListener("load", go, { once: true });
  return () => copy;
}
