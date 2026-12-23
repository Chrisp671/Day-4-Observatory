// The way from the front door (DEC-080) to the instrument, for the drivers
// that work the instrument itself: Clock, in the bar, as a visitor goes there.
export async function onClock(page) {
  const clock = page.locator("#bar [data-go=day4]");
  await clock.waitFor();
  await clock.evaluate((b) => b.click());
}
