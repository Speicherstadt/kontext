/**
 * The colour pickers of categories and calendars: a dot per colour, a ring around the chosen one.
 * With forced colours (contrast themes on Windows) the browser drops backgrounds and shadows. The
 * dot keeps its colour there, since it is what one picks, and a border stands in for the ring.
 */
export const COLOR_DOT = "rounded-full forced-color-adjust-none";

export const CHOSEN_COLOR =
  "ring-2 ring-muted forced-colors:border-2 forced-colors:border-[Highlight]";
