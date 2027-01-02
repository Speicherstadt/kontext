/**
 * Name and icon of this instance as the page carries them: title, favicon and what an iPhone takes for the home
 * screen. The server writes them into the page (server/app-identity/files.ts); a page the service worker kept from
 * before a change is brought up to date here.
 */

import { APP_COLORS, type AppColor, type AppIdentity, iconsOf, KONTEXT } from "@/lib/app-identity";
import { z } from "@/lib/zod";

/** The address of one of the icon's files; the demo lies in a folder. */
export const iconAt = (color: AppColor, file: string): string =>
  `${import.meta.env.BASE_URL}${iconsOf(color).slice(1)}/${file}`.replace(/\/{2,}/, "/");

const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
const link = (rel: string) => document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);

export const shownIdentity = (): AppIdentity => ({
  name: meta("application-name")?.content || KONTEXT.name,
  color: (link("icon")?.href.match(/\/icons\/(\w+)\/[^/]+$/)?.[1] as AppColor) ?? KONTEXT.color,
});

const KEY = "kontext.appIdentity";
const keptSchema = z.object({ name: z.string().min(1), color: z.enum(APP_COLORS) });

const keep = (identity: AppIdentity): void => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(identity));
  } catch {
    // Without storage the page starts with what it came with.
  }
};

const kept = (): AppIdentity | null => {
  try {
    return keptSchema.parse(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return null;
  }
};

const write = ({ name, color }: AppIdentity): void => {
  document.title = name;
  meta("application-name")?.setAttribute("content", name);
  meta("apple-mobile-web-app-title")?.setAttribute("content", name);
  link("icon")?.setAttribute("href", iconAt(color, "favicon.svg"));
  link("apple-touch-icon")?.setAttribute("href", iconAt(color, "apple-touch-icon.png"));
};

/** What the server says now: shown, and kept for the next start. */
export const showIdentity = (identity: AppIdentity): void => {
  write(identity);
  keep(identity);
};

/**
 * Before the first paint, so the icon does not change under the eye and is right without a network. Only for a page
 * the service worker delivered: one from the server is newer than what this device remembers.
 */
export const showKeptIdentity = (): void => {
  const identity = navigator.serviceWorker?.controller ? kept() : null;
  if (identity) write(identity);
};
