/**
 * Name and icon of this instance as the page carries them: title, favicon and what an iPhone takes for the home
 * screen. The server writes them into the page (server/app-identity/files.ts); a page the service worker kept from
 * before a change is brought up to date here.
 */
import { type AppColor, type AppIdentity, iconsOf, KONTEXT } from "@/lib/app-identity";

/** The address of one of the icon's files; the demo lies in a folder. */
export const iconAt = (color: AppColor, file: string): string =>
  `${import.meta.env.BASE_URL}${iconsOf(color).slice(1)}/${file}`.replace(/\/{2,}/, "/");

const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
const link = (rel: string) => document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);

export const shownIdentity = (): AppIdentity => ({
  name: meta("application-name")?.content || KONTEXT.name,
  color: (link("icon")?.href.match(/\/icons\/(\w+)\/[^/]+$/)?.[1] as AppColor) ?? KONTEXT.color,
});

export const showIdentity = ({ name, color }: AppIdentity): void => {
  document.title = name;
  meta("application-name")?.setAttribute("content", name);
  meta("apple-mobile-web-app-title")?.setAttribute("content", name);
  link("icon")?.setAttribute("href", iconAt(color, "favicon.svg"));
  link("apple-touch-icon")?.setAttribute("href", iconAt(color, "apple-touch-icon.png"));
};
