// The way from the front door (DEC-080) to the instrument, for the drivers
// that work the instrument itself. Its three views have no tab row on the page
// any more: Clock is in the bar, and the full lists are one tap past the Stars
// and Planets pages. `onClock` goes there as a visitor does, and then shows the
// tab row, so that a driver can still move between the views by its tabs.
export async function onClock(page) {
  const clock = page.locator("#bar [data-go=day4]");
  await clock.waitFor();
  await clock.evaluate((b) => b.click());
  await showTabs(page);
}
/** Where a shared link has already opened its own view. */
export const showTabs = (page) => page.addStyleTag({ content: "#modes{display:flex!important}" });
