/**
 * Bemerkt neue App-Passwörter und API-Schlüssel bei Stalwart. Sie gelten in Mailprogrammen über den
 * Stichtag hinaus: Wer ein gestohlenes Passwort hat, legte sonst unbemerkt eines an. Das geht auch danach,
 * direkt bei Stalwart: Ein neues Passwort hebt den Ablauf auf, bis der Abgleich ihn neu setzt (`account_set`
 * in crates/jmap/src/registry/mapping/account.rs von stalwartlabs/stalwart v1.3.2). Verglichen wird wie in
 * setup-watch.ts mit dem vorigen Durchgang; der erste merkt sich nur, was da ist.
 */
import type { StalwartAccount } from "../company/accounts";
import type { Db } from "../db";
import { createSeen } from "./seen";

export const APP_PASSWORDS_SEEN_KEY = "appPasswordsSeen";

export type NewAppPassword = { kind: "AppPassword" | "ApiKey"; name: string };

/** `suspicious`: In Kontext konnte es so nicht entstehen, die Meldung geht auch an die Firmenverwaltung. */
export type AppPasswordReport = (
  email: string,
  added: NewAppPassword,
  suspicious: boolean,
) => Promise<void>;

type Entry = NewAppPassword & { key: string; createdAt: string };

const entriesOf = (account: StalwartAccount): Entry[] =>
  Object.values(account.credentials ?? {}).flatMap((credential) => {
    const kind = credential["@type"];
    if (kind !== "AppPassword" && kind !== "ApiKey") return [];
    const { credentialId = "", createdAt = "", description } = credential;
    // Die Kennung eines gelöschten vergibt Stalwart wieder; erst mit der Zeit ist sie eindeutig.
    return [{ kind, name: description ?? "", key: `${credentialId} ${createdAt}`, createdAt }];
  });

export const createAppPasswordWatch = (db: Db, report: AppPasswordReport) => {
  const seen = createSeen(db, APP_PASSWORDS_SEEN_KEY);
  return {
    forget: seen.forget,
    /** `lacking`: Personen, die am Stichtag `from` ohne zweite Stufe gesperrt sind. */
    compare: async (
      accounts: StalwartAccount[],
      from: string,
      lacking: (account: StalwartAccount) => boolean,
    ) => {
      const has = accounts.flatMap((account) => {
        const entries = entriesOf(account);
        return entries.length ? [{ account, entries }] : [];
      });
      const before = await seen.read();
      // Zuerst merken: Scheitert eine Mail, soll nicht jeder Durchgang alle wiederholen.
      await seen.save(
        Object.fromEntries(
          has.map(({ account, entries }) => [account.id, entries.map(({ key }) => key)]),
        ),
      );
      if (!before) return;
      for (const { account, entries } of has)
        for (const { key, kind, name, createdAt } of entries) {
          const email = account.emailAddress;
          if (!email || before[account.id]?.includes(key)) continue;
          const suspicious = lacking(account) && Date.parse(createdAt) >= Date.parse(from);
          await report(email, { kind, name }, suspicious).catch((error: Error) =>
            console.error(`App-Passwort von ${email} nicht gemeldet: ${error.message}`),
          );
        }
    },
  };
};
