/** Asks the server how this instance calls itself; open without a session. Also for the service worker. */
import type { AppIdentity } from "../lib/app-identity";

/** After this long a notification rather comes with Kontext's own icon than late. */
const LIMIT_MS = 5_000;

export const askAppIdentity = async (): Promise<AppIdentity> => {
  const response = await fetch("/api/app", {
    credentials: "same-origin",
    signal: AbortSignal.timeout(LIMIT_MS),
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as AppIdentity;
};
