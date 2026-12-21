/** One screen lock per visible visit. No retry loop after refusal or system release. */
type Lease = Pick<WakeLockSentinel, "released" | "release" | "addEventListener">;
export function awake(request: () => Promise<Lease>, report: (enabled: boolean, message: string) => void,
  hidden: () => boolean = () => false) {
  let wanted = false;
  let visible = true;
  let lease: Lease | undefined;
  let pending: symbol | undefined;

  const lost = (): void => {
    lease = undefined;
    // The visibility state changes before the browser dispatches visibilitychange.
    if (hidden()) {
      visible = false;
      report(true, "Paused");
      return;
    }
    wanted = false;
    report(false, "Screen lock unavailable. Try again.");
  };
  const sync = async (): Promise<void> => {
    if (!wanted || !visible) {
      pending = undefined;
      const old = lease;
      lease = undefined;
      report(wanted, wanted ? "Paused" : "");
      await old?.release().catch(() => {});
      return;
    }
    if (lease || pending) return;
    const attempt = Symbol();
    pending = attempt;
    report(true, "Requesting…");
    try {
      const current = await request();
      if (pending !== attempt) {
        void current.release().catch(() => {});
        return;
      }
      if (current.released) return lost();
      lease = current;
      current.addEventListener("release", () => {
        if (lease === current) lost();
      }, { once: true });
      report(true, "Screen will stay awake");
    } catch {
      if (pending === attempt) lost();
    } finally {
      if (pending === attempt) pending = undefined;
    }
  };
  return {
    select(value: boolean) { wanted = value; return sync(); },
    visibility(value: boolean) { visible = value; return wanted ? sync() : Promise.resolve(); },
  };
}
