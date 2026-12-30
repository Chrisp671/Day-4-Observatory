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
    "A phone may clear it if you do not open it for a week or more. To keep it, add Day4 to your Home Screen, then open it from there once while you still have a signal.",
  ],
  "not yet": ["Not saved yet. Open the app once where the signal is good, before you go out."],
  cannot: ["This browser cannot save the app, so it needs a signal to open."],
};

/** Longest the first copy is said to be on its way. */
const LONG_MS = 180_000;

export function keepCopy(win: Window & typeof globalThis, changed: () => void): () => Copy {
  let copy: Copy = "saving";
  const say = (to: Copy): void => { if (copy !== to) { copy = to; changed(); } };
  const workers = win.navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (workers === undefined) return () => "cannot";
  const slow = win.setTimeout(() => { if (copy === "saving") say("not yet"); }, LONG_MS);
  /** Which version this page is: the build writes it in. */
  const build = win.document.querySelector<HTMLMetaElement>('meta[name="day4-build"]')?.content ?? "";
  // The worker looks, and fetches anything the phone has cleared since.
  const ask = (worker: ServiceWorker | null): void => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => {
      // This version's own copy has still to come. The first wait for it is timed; after an answer, nothing is known to be on its way.
      if (e.data === null) { if (copy === "kept") say("not yet"); return; }
      win.clearTimeout(slow);
      say(e.data === true ? "kept" : "not yet");
    };
    worker?.postMessage({ build }, [port2]);
  };
  workers.addEventListener("controllerchange", () => ask(workers.controller));
  const start = async (): Promise<void> => {
    // A copy from before answers for itself: looking for a newer one can hang on a poor signal.
    const before = (await workers.getRegistration().catch(() => undefined))?.active ?? null;
    if (before !== null) ask(before);
    try {
      await workers.register("./sw.js");
    } catch { // Refused, as in a private window, or the signal went.
      if (before === null) say(win.navigator.onLine ? "cannot" : "not yet");
      return;
    }
    if (before === null) ask((await workers.ready).active);
  };
  const go = (): void => { void start().catch(() => say("not yet")); };
  if (win.document.readyState === "complete") go(); else win.addEventListener("load", go, { once: true });
  return () => copy;
}
