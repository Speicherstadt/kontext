/**
 * Das Protokoll der Firmenverwaltung: wer wann was an wem geändert hat. Geschrieben wird nur hier, für alle
 * Routen unter /api/company: genau ein Eintrag, wenn die Änderung gelang, keiner, wenn sie abgelehnt
 * wurde. Was darin steht, sagt je Route die Tabelle DESCRIPTIONS; audit.test.ts zählt sie gegen alle
 * registrierten Routen, damit keine neue ohne Beschreibung bleibt.
 *
 * - **Teilerfolg:** Scheitert ein späterer Schritt, nachdem einer geschrieben ist (`applied` in
 *   context.ts), steht die Änderung mit dem Vermerk „partly“ da: Beim Austritt ist der Zugang dann
 *   gesperrt, auch wenn die Übergabe fehlt.
 * - **Das Schreiben scheitert** (Platte voll): Die Änderung bleibt, denn sie steht schon in Stalwart, und
 *   die Antwort auch, denn darin kann ein Passwort stehen, das es nur einmal gibt. Der ganze Eintrag geht
 *   stattdessen in die Ausgabe des Servers.
 */
import type { Context, MiddlewareHandler } from "hono";
import { matchedRoutes } from "hono/route";
import type { AuditDetail, AuditParty, NewAuditEntry } from "./audit-actions";
import { type Describe, partyOf, text } from "./audit-facts";
import type { AuditLog } from "./audit-log";
import { PEOPLE } from "./audit-people";
import { SETTINGS } from "./audit-settings";
import type { Env } from "./context";

const BASE = "/api/company";
const READING = ["GET", "HEAD", "OPTIONS"];

/** Je ändernder Route („POST /employees“), was im Eintrag steht. */
export const DESCRIPTIONS: Record<string, Describe> = { ...PEOPLE, ...SETTINGS };

/** Routen, die keine eigene Änderung sind, mit dem Grund. */
export const NOT_LOGGED: Record<string, string> = {
  "POST /sso/test": "fragt nur, ob Anbieter und Stalwart antworten",
  "PUT /migrations/:id/file":
    "ein Stück der Datei; der Umzug steht seit POST /migrations im Protokoll",
};

/** Die Route, die geantwortet hat, ohne den Ort, an dem die Firmenverwaltung hängt. */
const routeOf = (c: Context<Env>): string | undefined =>
  matchedRoutes(c)
    .find(({ method }) => method === c.req.method)
    ?.path.replace(BASE, "");

/** Der erste Parameter im Pfad, etwa die Nummer des Kontos. */
const idIn = (route: string, path: string): string => {
  const at = route.split("/").findIndex((part) => part.startsWith(":"));
  return at < 0 ? "" : decodeURIComponent(path.replace(BASE, "").split("/")[at] ?? "");
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const recordOf = async (json: () => Promise<unknown>): Promise<Record<string, unknown>> => {
  const value = await json().catch(() => null);
  return isRecord(value) ? value : {};
};

/** Ein Konto, wie es in den Eintrag kommt. */
const written = ({ id, name, email }: AuditParty): AuditParty => ({
  id,
  name: text(name),
  email: text(email),
});

const onlyOnce = (parties: (AuditParty | undefined)[]): AuditParty[] => [
  ...new Map(
    parties.flatMap((party) => (party ? [[party.id, written(party)] as const] : [])),
  ).values(),
];

const entryOf = async (c: Context<Env>, failed: boolean): Promise<NewAuditEntry | null> => {
  const loaded = c.get("loaded");
  const route = routeOf(c);
  const description = route && DESCRIPTIONS[`${c.req.method} ${route}`];
  if (!description) return null;
  const described = description({
    loaded,
    id: idIn(route, c.req.path),
    // Hono hält den gelesenen Inhalt fest (HonoRequest), er lässt sich hier ein zweites Mal lesen.
    body: await recordOf(() => c.req.json()),
    answer: failed ? {} : await recordOf(() => c.res.clone().json()),
    about: c.get("about") ?? {},
  });
  if (!described) return null;
  const partly: AuditDetail[] = failed ? [{ field: "partly", value: true }] : [];
  return {
    actor: written(partyOf(loaded, loaded.selfId) ?? { id: loaded.selfId, name: "", email: "" }),
    action: described.action,
    targets: onlyOnce(described.targets ?? []),
    details: [...partly, ...(described.details ?? []).flatMap((one) => one ?? [])],
  };
};

/** Schreibt nach jeder gelungenen Änderung einen Eintrag; die Antwort wartet darauf. */
export const createAudit =
  (log: Pick<AuditLog, "add">): MiddlewareHandler<Env> =>
  async (c, next) => {
    await next();
    if (READING.includes(c.req.method) || !c.get("loaded")) return;
    const failed = !c.res.ok;
    if (failed && !c.get("applied")) return;
    // Auch ein Fehler in einer Beschreibung darf die Antwort nicht verdrängen.
    const entry = await entryOf(c, failed).catch((error: Error) => {
      console.error(`Protokoll: ${c.req.method} ${routeOf(c)} nicht beschrieben: ${error.message}`);
      return null;
    });
    if (!entry) return;
    await log.add(entry).catch((error: Error) => {
      console.error(`Protokoll nicht geschrieben (${error.message}): ${JSON.stringify(entry)}`);
    });
  };
