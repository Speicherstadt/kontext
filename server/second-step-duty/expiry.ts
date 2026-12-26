/**
 * Die Pflicht auch für Mailprogramme, die sich direkt bei Stalwart anmelden (IMAP, SMTP, POP3,
 * ManageSieve, CalDAV, CardDAV, Exchange): Ab dem Stichtag läuft bei Personen ohne Code und ohne Passkey
 * das Hauptpasswort in Stalwart ab. Es reicht dann nur noch, um Passwort und Code zu ändern
 * (`assert_is_valid` in crates/common/src/auth/access_token.rs von stalwartlabs/stalwart v1.3.2);
 * App-Passwörter, eingehende Mails, Weiterleitungen, Abwesenheit und geplante Mails laufen weiter.
 *
 * - **Woran Kontext seinen Eintrag erkennt:** an genau dieser Zeit in der Vergangenheit, `OWN_EXPIRY`.
 *   Stalwart selbst setzt nur künftige (`passwordDefaultExpiry`). Jeder andere Eintrag gehört jemand
 *   anderem und bleibt, wie er ist. Ohne eigene Liste lässt sich so alles zurücknehmen, auch vom
 *   Notausgang (off.ts), nach einem Absturz oder mit einer neuen Datenbank.
 * - **Kein Lauf beginnt von vorn oder hinterlässt etwas Halbes:** Jeder vergleicht nur, was ist, mit dem,
 *   was sein soll. Was heute scheitert, holt der nächste nach (recheck.ts).
 */
import { chunk } from "../../src/lib/chunk";
import {
  isCompanyUser,
  passwordKey,
  type StalwartAccount,
  secondStepOf,
} from "../company/accounts";
import type { Management } from "../company/management";
import { oneByOne } from "../in-turn";

export const OWN_EXPIRY = "2001-02-03T04:05:06Z";

/** So viele Konten je Anfrage; Stalwart nimmt höchstens 500 (`maxObjectsInSet`). */
const PIECE = 100;

export type ExpiryDeps = {
  management: Pick<
    Management,
    "listAccounts" | "updateAccounts" | "loadRoles" | "directoryDomains"
  >;
  now?: () => number;
};

type Wanted = (account: StalwartAccount) => boolean;

const passwordOf = (account: StalwartAccount) => {
  const key = passwordKey(account);
  return key === undefined ? null : { key, expiresAt: account.credentials?.[key]?.expiresAt };
};

/** Ob das Passwort dieses Kontos durch Kontext abgelaufen ist. */
export const isOwnExpiry = (account: StalwartAccount): boolean => {
  const at = passwordOf(account)?.expiresAt;
  return Boolean(at) && Date.parse(at as string) === Date.parse(OWN_EXPIRY);
};

/** Ob dort schon ein Ablauf steht, der nicht von Kontext ist. */
export const hasOtherExpiry = (account: StalwartAccount): boolean =>
  Boolean(passwordOf(account)?.expiresAt) && !isOwnExpiry(account);

/** Was an diesem Konto zu ändern ist; null, wenn nichts. */
const patchOf = (account: StalwartAccount, wanted: boolean): Record<string, unknown> | null => {
  const password = passwordOf(account);
  if (!password || hasOtherExpiry(account) || isOwnExpiry(account) === wanted) return null;
  return { [`credentials/${password.key}/expiresAt`]: wanted ? OWN_EXPIRY : null };
};

const sameAddress = (account: StalwartAccount, email: string) =>
  account.emailAddress?.toLowerCase() === email.toLowerCase();

const always = async () => true;

export const createExpiry = ({ management, now = Date.now }: ExpiryDeps) => {
  // Läuft das Einrichten einer Person neben dem Abgleich, schriebe der sonst nach ihrer Freigabe.
  const inTurn = oneByOne();
  // let: über die Durchgänge hinweg; ohne Pflicht fragt so nur der erste nach dem Start alle Konten ab.
  let clean = false;

  /** Personen ohne zweite Stufe, deren Passwort Stalwart selbst prüft. */
  const withoutSecondStep = async (): Promise<Wanted> => {
    const [roles, elsewhere] = await Promise.all([
      management.loadRoles(),
      management.directoryDomains(),
    ]);
    return (account) =>
      isCompanyUser(account, roles) &&
      !elsewhere.has(account.domainId) &&
      secondStepOf(account) === "none";
  };

  /** Liest ein Stück frisch (Stalwart nummeriert die Einträge neu) und schreibt, was dann noch fehlt. */
  const writePiece = async (piece: StalwartAccount[], wanted: Wanted): Promise<string | null> => {
    const fresh = await management.listAccounts(piece.map(({ id }) => id));
    const patches = fresh.flatMap((account) => {
      const patch = patchOf(account, wanted(account));
      return patch ? [[account.id, patch] as const] : [];
    });
    const result = await management.updateAccounts(Object.fromEntries(patches));
    return result.ok ? null : result.error;
  };

  const write = async (
    accounts: StalwartAccount[],
    wanted: Wanted,
    still: () => Promise<boolean> = always,
  ) => {
    const due = accounts.filter((account) => patchOf(account, wanted(account)));
    const problems: string[] = [];
    for (const piece of chunk(due, PIECE)) {
      if (!(await still())) break;
      const problem = await writePiece(piece, wanted).catch((error: Error) => error.message);
      if (problem) problems.push(problem);
    }
    if (problems.length)
      throw new Error(`Ablauf der Passwörter nicht überall geändert: ${problems.join("; ")}`);
  };

  return {
    withoutSecondStep,
    /**
     * Gleicht alle ab. `inForce`: Der Stichtag ist da, und Stalwart prüft die Passwörter; sonst gibt es
     * keinen Ablauf. `still` fragt vor jedem Stück, ob das noch stimmt.
     */
    adjust: (accounts: StalwartAccount[], inForce: boolean, still?: () => Promise<boolean>) =>
      inTurn(async () => {
        clean = false;
        await write(accounts, inForce ? await withoutSecondStep() : () => false, still);
      }),
    /** Nimmt jeden eigenen Ablauf zurück; ist nichts mehr da, tut es nichts. */
    releaseAll: () =>
      inTurn(async () => {
        if (clean) return;
        await write(await management.listAccounts(), () => false);
        clean = true;
      }),
    /** Nach dem Einrichten: nur diese Person, und nur, wenn sie jetzt eine zweite Stufe hat. */
    release: (email: string) =>
      inTurn(async () => {
        const own = (await management.listAccounts()).filter((one) => sameAddress(one, email));
        await write(own, (account) => isOwnExpiry(account) && secondStepOf(account) === "none");
      }),
    /** Die Adressen, deren Passwort gerade durch Kontext abgelaufen ist. */
    expired: async (): Promise<string[]> =>
      (await management.listAccounts())
        .filter(isOwnExpiry)
        .map(({ emailAddress, name }) => emailAddress ?? name),
    /** Das Konto der Person, wenn ihr Passwort abgelaufen ist, durch wen auch immer; sonst null. */
    expiredAccount: async (email: string): Promise<StalwartAccount | null> => {
      const own = (await management.listAccounts()).find((one) => sameAddress(one, email));
      const at = own && passwordOf(own)?.expiresAt;
      return own && at && Date.parse(at) <= now() ? own : null;
    },
  };
};

export type Expiry = ReturnType<typeof createExpiry>;
