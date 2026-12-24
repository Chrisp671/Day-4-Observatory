// The way from the front door (DEC-080) to the instrument, for the drivers
// that work the instrument itself: from More, as a visitor goes there (DEC-084).
export async function onClock(page) {
  await page.locator("#bar [data-go=more]").evaluate((b) => b.click());
  const clock = page.locator("#pg-clock");
  await clock.waitFor();
  await clock.evaluate((b) => b.click());
}
