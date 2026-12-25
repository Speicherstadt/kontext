/** Personen mit und ohne zweite Stufe am echten Stalwart, für die Tests dazu. */
import { expect, type Page } from "@playwright/test";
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
