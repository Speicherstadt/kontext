/**
 * What every Firmenverwaltung request works with: the company as Stalwart has it now, the caller,
 * and the helpers to look things up and answer. Loaded fresh per request (a few accounts).
 */

import type { Context } from "hono";
import { z } from "zod";
import type { OpenDeadline } from "../../src/lib/open-deadline";
import type { SentCopy } from "../../src/lib/sent-copy";
import type { CategoryStore } from "../categories/store";
import {
  type Company,
  isCompanyUser,
  type Roles,
  type StalwartAccount,
  toCompany,
} from "./accounts";
import type { AuditParty } from "./audit-actions";
import type { AuditLog } from "./audit-log";
import type { BackupControl } from "./backup";
import type { Calendars } from "./calendars";
import type { ExternalHintStore } from "./external-hint";
import type { Mailstore } from "./mailstore";
import type { Management } from "./management";
import type { MigrationDeps } from "./migration-routes";
import type { CompanySettings } from "./settings";
import type { Folder } from "./sharing";
import type { SignatureDetailsStore } from "./signature-details";
import type { SyncDeps } from "./sync-routes";

export type CompanyDeps = {
  /** Das Protokoll: wer was geändert hat (audit.ts). */
  audit: AuditLog;
  management: Management;
  mailstore: Mailstore;
  /** Free and busy times of the company's calendars. */
  calendars: Calendars;
  settings: CompanySettings;
  /** Hinweis „Extern“: the switch and the partner domains (external-hint.ts). */
  externalHint: ExternalHintStore;
  /** Logos der Absender (sender-logos.ts): der Schalter. */
  senderLogos?: Pick<import("../logos/store").LogoStore, "enabled" | "setEnabled">;
  /** App-Name und Symbol dieser Instanz (app-identity.ts). */
  appIdentity?: import("../app-identity/store").AppIdentityStore;
  /** S/MIME authorities the company trusts beyond Mozilla's list (smime/authorities.ts). */
  smimeAuthorities?: import("../smime/authorities").AuthorityStore;
  /** What each person entered for the signature ([Telefon], [Mobil] …). */
  signatureDetails: SignatureDetailsStore;
  /** Categories of the shared mailboxes, for the rules that set them. */
  categories: CategoryStore;
  migrations: MigrationDeps;
  syncs: SyncDeps;
  /** The signed-in user's address, or null. */
  currentEmail: (request: Request) => Promise<string | null>;
  /** Ends the user's Kontext sessions (after deactivating or a new password). */
  endSessions: (email: string) => Promise<void>;
  random?: (size: number) => Uint8Array;
  /** How long the team chat keeps messages; changing it takes out what is older at once. */
  chatRetention?: { days: () => Promise<number>; setDays: (days: number) => Promise<void> };
  pruneChat?: () => Promise<number>;
  /**
   * After a shared mailbox's members or readers changed (its folder in Dokumente follows);
   * `answered`, ob Stalwart auf die Änderung geantwortet hat.
   */
  mailboxChanged?: (mailboxId: string, answered: boolean) => void;
  /** For the check of the domains' mail security (security.ts). */
  security?: {
    publicUrl: string;
    resolve: import("./security").Resolve;
    fetchPolicy?: (url: string) => Promise<string | null>;
  };
  /** Mails beim Versand verschlüsseln: Stalwart's encryption gateway (encryption-gateway.ts). */
  encryptionGateway?: import("./encryption-gateway").EncryptionGateway;
  /** Exchange und ActiveSync: `x:Exchange.enable` (exchange.ts). */
  exchange?: import("./setting-switch").SettingSwitch;
  /** Kalender-Links für Externe: `x:Calendar.publishEnable` (calendar-links.ts). */
  calendarLinks?: import("./setting-switch").SettingSwitch;
  /** Räume und Geräte (`x:Account` mit `@type: "Resource"`, resources.ts). */
  resources?: import("./resources").Resources;
  /** The Datensicherung, through files the host reads and writes (backup.ts). */
  backup?: BackupControl;
  /** Stalwart Community or Enterprise (edition.ts); Enterprise-only parts ask it. */
  edition?: import("./edition").EditionCheck;
  /** Used and licensed accounts of Stalwart Enterprise (license.ts). */
  license?: import("./license").LicenseCheck;
  /** Serverzustand from Stalwart Enterprise's metrics and traces (server-health-routes.ts). */
  serverHealth?: import("./server-health-routes").ServerHealth;
  /** Firmenlogo in Stalwart, Enterprise only (branding.ts). */
  branding?: import("./branding").Branding;
  /** Gelöschte Elemente wiederherstellen, Stalwart Enterprise (archive.ts). */
  archive?: import("./archive").Archive;
  /** KI-Spamfilter: Stalwart Enterprise's AiModel and SpamAi (spam-ai.ts). */
  spamAi?: import("./spam-ai").SpamAi;
  /** Gelöschte Konten wiederherstellen, with Stalwart Enterprise (deleted-accounts.ts). */
  deletedAccounts?: import("./deleted-accounts").DeletedAccounts;
  /** Die Pflicht zur zweiten Stufe (second-step.ts). */
  secondStep?: import("./second-step").SecondStepCompanyDeps;
  /** Anmeldung über Firmenkonto (SSO) and SCIM, Enterprise only (sso-routes.ts). */
  sso?: import("./sso-routes").SsoDeps;
};

export type Loaded = {
  company: Company;
  accounts: StalwartAccount[];
  /** Folders of the shared mailboxes, with `shareWith`. */
  folders: Record<string, Folder[]>;
  roles: Roles;
  selfId: string;
};

/** Was eine Route dem Protokoll dazu sagt, wo der Pfad nur eine interne Nummer nennt (audit.ts). */
export type About = {
  /** Das neue Konto oder das, dem der Umzug gilt. */
  account?: AuditParty;
  /** Das wiederhergestellte Konto ist ein gemeinsames Postfach. */
  mailbox?: boolean;
  /** Wie das heißt, was dazukam oder wegfiel: ein Zertifikat, eine Box, eine Ansage. */
  name?: string;
  /** Die Domains zu ihren Nummern in Stalwart. */
  domains?: Record<string, string>;
  /** „Gesendete Mails ablegen“, nur wenn es jetzt anders ist. */
  sentCopy?: SentCopy;
  /** „An offene Mails erinnern“ in Arbeitstagen, nur wenn es jetzt anders ist. */
  openDeadline?: OpenDeadline;
};

export type Env = {
  Variables: {
    /** Nur gesetzt, wenn die Anfrage mit dem Recht der Firmenverwaltung läuft. */
    loaded: Loaded;
    about?: About;
    /** Ein Schritt ist schon geschrieben, auch wenn ein späterer noch scheitert (`applied`). */
    applied?: true;
  };
};
export type Ctx = Context<Env>;

const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Loads the company for a request; null when the caller may not use the Firmenverwaltung. */
export const createLoader = ({ management, mailstore, currentEmail }: CompanyDeps) => {
  // let: lebt über alle Anfragen; die Rollen werden bei der ersten geladen und dann gemerkt.
  let roles: Roles | undefined;
  return async (request: Request, { folders = true } = {}): Promise<Loaded | null> => {
    const email = await currentEmail(request);
    if (!email) return null;
    roles ??= await management.loadRoles();
    const [accounts, domains] = await Promise.all([
      management.listAccounts(),
      management.listDomains(),
    ]);
    const plain = toCompany(accounts, roles, domains);
    const self = plain.employees.find((e) => sameAddress(e.email, email));
    if (!self?.admin || !self.active) return null;
    const groupFolders = folders
      ? await mailstore.listFolders(plain.mailboxes.map((mailbox) => mailbox.id))
      : {};
    return {
      company: toCompany(accounts, roles, domains, groupFolders),
      accounts,
      folders: groupFolders,
      roles,
      selfId: self.id,
    };
  };
};

export const bad = (error: string) => Response.json({ error }, { status: 400 });

/**
 * Merkt sich für das Protokoll, dass ab hier etwas geändert ist: In Routen mit mehreren Schritten steht
 * die Änderung dann auch dort, wenn ein späterer Schritt scheitert.
 */
export const applied = (c: Context<Env>) => c.set("applied", true);

/** Merkt sich eine Antwort von Stalwart, die ganz oder zum Teil gelang, und reicht sie durch. */
export const noted = <T extends { ok: true } | { ok: false; partly?: true }>(
  c: Context<Env>,
  result: T,
): T => {
  if (result.ok || result.partly) applied(c);
  return result;
};

export const notFound = () => Response.json({ error: "Nicht gefunden" }, { status: 404 });

/** The request body checked against a schema, or null. */
export const bodyOf = async <T>(c: Ctx, schema: z.ZodType<T>): Promise<T | null> => {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  return parsed.success ? parsed.data : null;
};

/**
 * Führt `write` aus und danach immer `follow`: Auch wenn Stalwart ablehnt oder nicht antwortet, kann
 * ein Teil schon geschrieben sein. `follow` erfährt, ob eine Antwort kam. Ergebnis oder Ausnahme von
 * `write` bleiben, wie sie sind.
 */
export const withFollowUp = async <T>(
  write: () => Promise<T>,
  follow: (answered: boolean) => void,
): Promise<T> => {
  const written = await write().catch((error: unknown) => {
    follow(false);
    throw error;
  });
  follow(true);
  return written;
};

export const usersOf = (loaded: Loaded) =>
  loaded.accounts.filter((account) => isCompanyUser(account, loaded.roles));
export const userOf = (loaded: Loaded, id: string) => usersOf(loaded).find((a) => a.id === id);
export const mailboxOf = (loaded: Loaded, id: string) =>
  loaded.company.mailboxes.find((mailbox) => mailbox.id === id);

export const fullName = z.string().trim().min(1).max(200);
export const addresses = z.array(z.string().trim().max(320)).max(50);
export const ids = z.array(z.string().max(64)).max(500);
