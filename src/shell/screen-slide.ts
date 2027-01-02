/**
 * Am Handy steht eine Ansicht nach der anderen da, gewählt über die Adresse. Ihre Tiefe sagt, von
 * welcher Seite die nächste hereingleitet: tiefer von rechts, zurück von links (screen-motion.ts).
 */
import { mailScreen } from "@/features/mail/search-params";

export type Place = { pathname: string; search?: Readonly<Record<string, unknown>> };
export type Slide = "forward" | "back";

/** Die Liste einer App, und jede Seite ohne eigene Ansichten darunter. */
const LIST = 1;

const MAIL_DEPTH = { folders: 0, list: LIST, reader: 2, compose: 3 } as const;

/** Je App, was in der Suche der Adresse eine Ansicht über der Liste öffnet; je Eintrag eine Tiefe. */
const OPENS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  admin: [["section"]],
  chat: [["channel"], ["thread"]],
  contacts: [["id", "manage"]],
  secure: [["message"]],
  settings: [["section"]],
  tasks: [["task"]],
};

const depthOf = ({ pathname, search = {} }: Place): number => {
  const app = pathname.split("/")[1] ?? "";
  if (app === "mail") return MAIL_DEPTH[mailScreen(search)];
  const levels = OPENS[app] ?? [];
  return LIST + levels.filter((keys) => keys.some((key) => search[key] !== undefined)).length;
};

const appOf = ({ pathname }: Place) => pathname.split("/")[1];

/**
 * Wohin es geht, oder nichts, wenn die Ansicht bleibt oder die App wechselt. Über Apps hinweg
 * gleitet nur, was unter einer Liste liegt: die Mail aus einer Kachel der Startseite, und zurück.
 */
export const slideBetween = (from: Place, to: Place): Slide | undefined => {
  const [before, after] = [depthOf(from), depthOf(to)];
  if (before === after) return undefined;
  if (appOf(from) !== appOf(to) && Math.max(before, after) <= LIST) return undefined;
  return after > before ? "forward" : "back";
};

/** Mailliste und Ordner liegen nebeneinander, unter derselben obersten Zeile (mail/phone-bar.tsx). */
export const areBeside = (from: Place, to: Place): boolean =>
  [from, to].every((place) => appOf(place) === "mail" && depthOf(place) <= LIST);
