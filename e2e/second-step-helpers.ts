/** Personen mit und ohne zweite Stufe am echten Stalwart, für die Tests dazu. */
import { DatabaseSync } from "node:sqlite";
import { expect, type Page } from "@playwright/test";
import { STALWART_ADMIN } from "../dev/config";
import { createManagement, createRequest } from "../server/company/management";
import { APP_PASSWORDS_SEEN_KEY } from "../server/second-step-duty/app-password-watch";
import { isOwnExpiry } from "../server/second-step-duty/expiry";
import { SEEN_KEY } from "../server/second-step-duty/setup-watch";
import { DUTY_KEY } from "../server/second-step-gate/policy";
import { createJmapClient } from "../src/jmap/client";
import { enableTwoFactor } from "../src/jmap/settings";
import { newSecret, otpauthUrl, totp } from "../src/lib/totp";
import { stamp } from "./company-helpers";
import { address, STALWART } from "./helpers";

export type Person = { email: string; name: string; password: string };

/** Legt eine Person an, ohne Dialog; `page` ist in der Firmenverwaltung angemeldet. */
export const createPerson = async (page: Page, name: string, admin = false): Promise<Person> => {
  const email = address(`handy-${stamp()}`);
  const created = await page.request.post("/api/company/employees", {
    data: { email, fullName: name, admin, mailboxIds: [] },
  });
  return { email, name, password: (await created.json()).password };
};

/** Richtet den Code ein; zurück kommt das Geheimnis der Authenticator-App. */
export const turnOnCode = async ({ email, password }: Person): Promise<string> => {
  const secret = newSecret();
  const client = createJmapClient({
    origin: STALWART,
    credentials: { username: email, password },
  });
  const url = otpauthUrl(secret, email);
  expect(await enableTwoFactor(client, password, url, await totp(secret))).toBe("ok");
  return secret;
};

/** DATABASE_PATH in playwright.config.ts */
const DATABASE = ".dev/e2e-server/kontext.db";

/**
 * Setzt den Stichtag an der Oberfläche vorbei, die keinen in der Vergangenheit annimmt; null schaltet
 * die Pflicht aus. Alle Specs teilen den Server: am Ende eines Tests immer mit `liftDuty` ausschalten.
 */
export const setDeadline = (from: string | null) => {
  const sqlite = new DatabaseSync(DATABASE, { timeout: 5_000 });
  try {
    sqlite.prepare("DELETE FROM company_setting WHERE key = ?").run(DUTY_KEY);
    if (from)
      sqlite
        .prepare("INSERT INTO company_setting (key, value, updated_at) VALUES (?, ?, 0)")
        .run(DUTY_KEY, JSON.stringify({ from }));
  } finally {
    sqlite.close();
  }
};

const management = () =>
  createManagement(createRequest(STALWART, `${STALWART_ADMIN.user}:${STALWART_ADMIN.password}`));

/** Wessen Passwort in Stalwart gerade durch Kontext abgelaufen ist (server/second-step-duty/expiry.ts). */
export const expiredPeople = async (): Promise<string[]> =>
  (await management().listAccounts())
    .filter(isOwnExpiry)
    .map(({ emailAddress }) => emailAddress ?? "");

/**
 * Schaltet die Pflicht aus und wartet, bis alle Passwörter wieder gelten: Sonst scheiterte der nächste Test
 * daran, etwa an seiner Anmeldung direkt bei Stalwart.
 */
export const liftDuty = async () => {
  setDeadline(null);
  await expect.poll(expiredPeople, { timeout: 15_000 }).toEqual([]);
};

/** Wartet, bis der Server sich gemerkt hat, wer schon was hat (setup-watch.ts, app-password-watch.ts). */
export const setupsRemembered = () =>
  expect
    .poll(() => {
      const sqlite = new DatabaseSync(DATABASE, { timeout: 5_000 });
      try {
        return sqlite
          .prepare("SELECT 1 FROM company_setting WHERE key IN (?, ?)")
          .all(SEEN_KEY, APP_PASSWORDS_SEEN_KEY).length;
      } finally {
        sqlite.close();
      }
    })
    .toBe(2);
