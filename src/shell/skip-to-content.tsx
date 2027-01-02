import { CONTENT, focusContent } from "@/lib/focus-content";
import { m } from "@/paraglide/messages";

/**
 * "Zum Inhalt springen": the first stop for Tab, seen only while it has the focus, past the rail
 * and the sidebar to the page's own content: where a page marks it (`data-skip-target`, the mail
 * and contact lists before their <main>), else its <main>; not one hidden on a phone's other
 * screen.
 */
export const SkipToContent = () => (
  <button
    type="button"
    // Nach einer Rückfrage springt er so wenig ein wie die Leisten (lib/focus.ts).
    data-app-bar
    // Der Ring ist hier das einzige Zeichen, dass der Sprung geklappt hat.
    onClick={() => focusContent(CONTENT, { ring: true })}
    className="sr-only rounded-lg border border-border bg-bg px-3 py-2 text-[14px] font-medium text-fg shadow-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100]"
  >
    {m.nav_skip_to_content()}
  </button>
);
