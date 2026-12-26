/**
 * App-Passwörter bei Stalwart (`x:AppPassword`; AppPassword in crates/registry/src/schema/structs.rs):
 * für Programme, die sich direkt beim Mailserver anmelden, etwa Outlook, Apple Mail oder ein Handy. Sie
 * gelten auch, wenn das Hauptpasswort dort einen Code verlangt oder abgelaufen ist
 * (server/second-step-duty/expiry.ts). Für Aufgaben über CalDAV hat Kontext eigene
 * (server/dav/app-passwords.ts).
 */
import { m } from "@/paraglide/messages";
import { assertSetOk, CAPABILITIES, type JmapClient } from "./client";

const STALWART = [CAPABILITIES.core, CAPABILITIES.stalwart];

export type MailAppPassword = { id: string; description: string; createdAt: string };

/** Das neueste zuerst. */
export const listMailAppPasswords = async (client: JmapClient): Promise<MailAppPassword[]> => {
  const { list } = await client.call<{ list: MailAppPassword[] }>(
    "x:AppPassword/get",
    { ids: null, properties: ["description", "createdAt"] },
    STALWART,
  );
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

/** Zurück kommt das Passwort; Stalwart nennt es nur in dieser Antwort. */
export const createMailAppPassword = async (client: JmapClient, name: string): Promise<string> => {
  const result = await client.call<{ created?: Record<string, { secret?: string }> }>(
    "x:AppPassword/set",
    { create: { a: { description: name, permissions: { "@type": "Inherit" }, allowedIps: {} } } },
    STALWART,
  );
  assertSetOk(result, "App-Passwort");
  const secret = result.created?.a?.secret;
  if (!secret) throw new Error(m.mail_app_passwords_not_created());
  return secret;
};

export const revokeMailAppPassword = async (client: JmapClient, id: string) =>
  assertSetOk(await client.call("x:AppPassword/set", { destroy: [id] }, STALWART), "App-Passwort");
