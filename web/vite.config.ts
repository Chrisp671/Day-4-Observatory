import { defineConfig } from "vite";
import { offline } from "./offline/plugin.ts";

export default defineConfig({
  // Relative base so the built site works at any mount path
  // (GitHub Pages project sites live under /<repo>/).
  base: "./",
  // The copy kept on a visitor's device, for where there is no signal (DEC-096).
  plugins: [offline()],
  // One page: the instrument. Design-review pages were scaffolding for
  // decisions now recorded in PLAN.md (DEC-016..027) and have been removed.
});
