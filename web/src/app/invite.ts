/**
 * Pass it on: the phone's own share sheet, or the link copied. The link is the
 * bare address, so whoever opens it sees their own sky; no place, no name and
 * no date of the sender's goes with it.
 */
export const INVITE_WORDS = "I have been looking up at the night sky. Come and see what is up where you are.";

export const bareLink = (href: string): string => {
  const u = new URL(href);
  return u.origin + u.pathname;
};

/** What to say about it, or "" when the share sheet said it all. */
export const invite = (win: Window): Promise<string> => pass(win, INVITE_WORDS);

export async function pass(win: Window, words: string): Promise<string> {
  const url = bareLink(win.location.href), nav = win.navigator;
  if (typeof nav.share === "function") {
    try {
      await nav.share({ title: "Day4 Observatory", text: words, url });
      return "";
    } catch (e) {
      // Closing the sheet is an answer, not a fault.
      if ((e as Error)?.name === "AbortError") return "";
    }
  }
  try {
    await nav.clipboard.writeText(`${words} ${url}`);
    return "Copied. Paste it into a message.";
  } catch {
    return `Send them this: ${words === INVITE_WORDS ? "" : `${words} `}${url}`;
  }
}
