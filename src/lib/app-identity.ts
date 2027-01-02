/**
 * How this instance of Kontext calls itself and looks as an app: its name and the color of its icon, so several
 * instances on one device can be told apart. Shared by the server (server/app-identity/), the app and the script
 * that draws the icons (dev/icons.ts).
 */

/** The icon's colors; each has its files under `iconsOf`. The first one is Kontext's own. */
export const APP_COLORS = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
] as const;

export type AppColor = (typeof APP_COLORS)[number];

/** Long enough for a company's name; the home screen cuts it off far earlier anyway. */
export const APP_NAME_MAX = 40;

export type AppIdentity = { name: string; color: AppColor };

export const KONTEXT: AppIdentity = { name: "Kontext", color: "gray" };

/**
 * Where a color's icons are. An address of its own for each: browsers take an icon for unchanged while its address
 * stays the same (https://developer.chrome.com/blog/improvements-to-web-app-updates).
 */
export const iconsOf = (color: AppColor): string =>
  color === KONTEXT.color ? "" : `/icons/${color}`;
