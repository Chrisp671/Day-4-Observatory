/**
 * WHERE ARE YOU? One question over whatever was open, and back to it.
 * A city, a ZIP code or the phone's own answer; the editor with its
 * coordinates and saved sites is one tap further, for whoever wants it.
 */
import type { CityOption } from "./shell";

export interface PlaceHost {
  /** "" while no place is known. */
  placeName(): string;
  guessed(): boolean;
  /** Results, words to say instead, or null while the list is on its way. */
  search(query: string): readonly CityOption[] | string | null;
  pick(id: number): void;
  /** The guess was right. */
  yes(): void;
  /** Called from a tap. Answers through `say`, or through `done`. */
  locate(): void;
  /** The full editor. */
  exact(): void;
}
export interface PlaceSheet {
  open(then?: () => void): void;
  say(words: string): void;
  /** The list arrived. */
  again(): void;
  /** A place was chosen, by whatever way. */
  done(): void;
}

export function mountPlace(doc: Document, host: PlaceHost): PlaceSheet {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "", id = ""): HTMLElementTagNameMap[K] => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (id) e.id = id;
    return e;
  };
  const button = (id: string, cls: string, text: string, press: () => void): HTMLButtonElement => {
    const b = make("button", cls, text, id);
    b.type = "button";
    b.addEventListener("click", press);
    return b;
  };
  const dialog = make("dialog", "fi sc place", "", "place");
  dialog.dataset["screen"] = "list";
  dialog.setAttribute("aria-labelledby", "pl-title");
  const title = make("h2", "fi-title", "Where are you?", "pl-title");
  title.tabIndex = -1;
  const head = make("div", "fi-head");
  head.append(title, button("pl-close", "fi-plain", "Close", () => dialog.close()));
  const top = make("div", "fi-top");
  top.append(head);
  const lead = make("p", "sc-lead", "The sky is different in every place.");
  const yes = button("pl-yes", "fi-go sc-wide", "", () => host.yes());
  const locate = button("pl-locate", "fi-go sc-wide", "Use my location", () => host.locate());
  const label = make("label", "sc-lead", "Or type your city or ZIP code");
  label.htmlFor = "pl-in";
  const input = make("input", "pl-in", "", "pl-in");
  input.type = "search";
  input.autocomplete = "off";
  input.setAttribute("enterkeyhint", "search");
  const note = make("p", "sc-lead pl-note");
  note.setAttribute("role", "status");
  const list = make("ul", "fi-list", "", "pl-list");
  const kept = make("p", "sc-note", "Your place stays on this device.");
  const body = make("div", "fi-body");
  body.append(lead, yes, locate, label, input, note, list, kept,
    button("pl-exact", "fi-plain pl-exact", "Type exact coordinates", () => { then = null; dialog.close(); host.exact(); }));
  dialog.append(top, body);
  doc.body.append(dialog);

  let then: (() => void) | null = null;
  const say = (words: string): void => { note.textContent = words; note.hidden = words === ""; };
  function find(): void {
    const q = input.value.trim();
    if (q === "") { list.replaceChildren(); say(""); return; }
    const got = host.search(q);
    if (got === null || typeof got === "string") {
      list.replaceChildren();
      say(got ?? "Getting the list of cities.");
      return;
    }
    say(got.length === 0 ? "No match yet. Try the nearest larger town." : "");
    list.replaceChildren(...got.map((c) => {
      const li = make("li");
      const b = button("", "fi-thing", "", () => host.pick(c.id));
      b.append(make("span", "fi-name", c.name), make("span", "fi-look", c.detail));
      li.append(b);
      return li;
    }));
  }
  input.addEventListener("input", find);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); list.querySelector("button")?.click(); }
  });
  dialog.addEventListener("close", () => { if (!dialog.open) then = null; });

  return {
    open(after) {
      if (dialog.open) return;
      then = after ?? null;
      const name = host.placeName(), ask = host.guessed() && name !== "";
      yes.hidden = !ask;
      yes.textContent = `I am near ${name}`;
      locate.className = ask ? "fi-quiet sc-wide" : "fi-go sc-wide";
      input.value = "";
      list.replaceChildren();
      say("");
      dialog.showModal();
      body.scrollTop = 0;
      title.focus({ preventScroll: true });
    },
    say: (words) => { if (dialog.open) say(words); },
    again: () => { if (dialog.open) find(); },
    done: () => {
      if (!dialog.open) return;
      const go = then;
      then = null;
      dialog.close();
      go?.();
    },
  };
}
