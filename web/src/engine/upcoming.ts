/**
 * The next rising, setting or crossing, remembered until it happens.
 *
 * A search is dear, and a hand on the Sun or the clock's own seconds asked for
 * every one of them again at each new minute, though the next sunset is the
 * same sunset until it has passed. One found stays good for every instant from
 * where its search began until the event itself.
 */
const BACK_MS = 6 * 3_600_000;
const MOST = 200;
const found = new Map<string, { readonly from: number; readonly at: number }>();

/** The first event after `t`; `search` gives the first after the instant it is
 * handed, or null for none within its reach. `key` names the event and place. */
export function nextEvent(key: string, t: number, search: (from: number) => number | null): number | null {
  const kept = found.get(key);
  if (kept !== undefined && kept.from <= t && t < kept.at) return kept.at;
  // Begun a little early, so a hand moving backwards is answered too.
  let from = t - BACK_MS, at = search(from);
  // It came before the instant asked about, or lies past the shortened reach.
  if (at === null || at <= t) at = search(from = t);
  if (at === null || at <= t) return at;
  if (found.size >= MOST) found.clear();
  found.set(key, { from, at });
  return at;
}
