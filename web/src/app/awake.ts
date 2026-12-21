/** One screen lock per visible visit. No retry loop after refusal or system release. */
type Lease = Pick<WakeLockSentinel, "released" | "release" | "addEventListener">;
export function awake(request: () => Promise<Lease>, report: (enabled: boolean, message: string) => void) {
  let wanted = false;
  let visible = true;
  let lease: Lease | undefined;
  let pending = false;

  const lost = (): void => {
    lease = undefined;
    wanted = false;
    report(false, "Screen lock unavailable. Try again.");
  };
  const sync = async (): Promise<void> => {
    if (!wanted || !visible) {
      const old = lease;
      lease = undefined;
      report(wanted, wanted ? "Paused" : "");
      await old?.release().catch(() => {});
      return;
    }
    if (lease || pending) return;
    pending = true;
    report(true, "Requesting…");
    try {
      const current = await request();
      if (!wanted || !visible) {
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
      if (wanted && visible) lost();
    } finally {
      pending = false;
    }
  };
  return {
    select(value: boolean) { wanted = value; return sync(); },
    visibility(value: boolean) { visible = value; return wanted ? sync() : Promise.resolve(); },
  };
}
