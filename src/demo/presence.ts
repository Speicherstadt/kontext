/**
 * Presence in the demo (/api/presence): nobody else is there, so the colleagues show one of each –
 * at their desk, away, reachable only on the phone.
 */
import type { People, PersonStatus } from "../../server/model/presence";
import { json } from "./respond";
import { type Store, visibleAccounts } from "./store";

/** Until noon tomorrow, so that it is never over while someone looks around. */
const tomorrowNoon = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12).toISOString();

export const createDemoPresence = (now = new Date()): Map<string, PersonStatus> =>
  new Map([["max", { memberId: "max", mode: "away", until: tomorrowNoon(now) }]]);

/** Null for a path that is not presence's. */
export const handlePresence = async (
  store: Store,
  statuses: Map<string, PersonStatus>,
  request: Request,
  path: string,
): Promise<Response | null> => {
  if (!path.startsWith("/api/presence")) return null;
  const me = visibleAccounts(store)[0]?.id;
  if (!me) return json({ error: "Nicht angemeldet" }, 401);
  if (path === "/api/presence/status") {
    const status = (await request.json()) as Omit<PersonStatus, "memberId">;
    statuses.set(me, { ...status, memberId: me });
    return new Response(null, { status: 204 });
  }
  const people: People = {
    online: [me, "jonas", "anna"],
    onMobile: ["sandra"],
    onCall: [],
    statuses: [...statuses.values()],
  };
  return json(people);
};
