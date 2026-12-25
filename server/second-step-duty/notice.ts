/**
 * Was auf ein Einrichten folgt: ein Eintrag im Protokoll und eine Mail an die Person. Wer nur ein
 * gestohlenes Passwort hat, könnte vor der Person eine eigene zweite Stufe einrichten; verhindern lässt
 * sich das ohne einen zweiten Weg zur Person nicht, aber bemerken. Ab dem Stichtag geht die Mail auch an
 * die Firmenverwaltung: Bis dahin öffnet das Passwort allein ohnehin alles, danach wäre es der Schlüssel,
 * und die Mail an die Person könnte löschen, wer in ihrem Postfach ist. Ebenso für ein neues App-Passwort
 * (app-password-watch.ts).
 */
import type { Employee } from "../company/accounts";
import type { AuditLog } from "../company/audit-log";
import type { MailToImport } from "../migration/mail-import";
import { encodeWord } from "../phone/phone-mail";
import type { NewAppPassword } from "./app-password-watch";

export type Method = "code" | "passkey";

export type NoticeDeps = {
  audit: Pick<AuditLog, "add">;
  employees: () => Promise<Employee[]>;
  importer: {
    folders: (accountId: string) => Promise<{ id: string; role: string | null }[]>;
    importMails: (accountId: string, mails: MailToImport[]) => Promise<{ failed: string[] }>;
  };
  publicUrl: string;
  now?: () => Date;
};

const METHOD: Record<Method, string> = {
  code: "die Anmeldung mit einem Code aus einer Authenticator-App",
  passkey: "ein Passkey",
};

const mailOf = (to: string, subject: string, lines: string[], at: Date): Uint8Array =>
  new TextEncoder().encode(
    [
      `From: ${encodeWord("Kontext")} <${to}>`,
      `To: <${to}>`,
      `Subject: ${encodeWord(subject)}`,
      `Date: ${at.toUTCString().replace("GMT", "+0000")}`,
      `Message-ID: <second-step-${crypto.randomUUID()}@${to.split("@")[1] ?? "kontext"}>`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(lines.join("\r\n"), "utf8").toString("base64").replace(/.{76}/g, "$&\r\n"),
      "",
    ].join("\r\n"),
  );

const toPerson = (person: Employee, method: Method, url: string) => [
  `Für Ihr Konto ${person.email} wurde in Kontext eine zweite Stufe eingerichtet: ${METHOD[method]}.`,
  "",
  "Waren Sie das, ist nichts zu tun.",
  "",
  "Waren Sie es nicht, kennt jemand Ihr Passwort. Bitte melden Sie sich gleich bei Ihrer Firmenverwaltung: Sie kann die zweite Stufe zurücksetzen und ein neues Passwort vergeben.",
  "",
  url,
];

const toAdmin = (person: Employee, method: Method, url: string) => [
  `${person.fullName} (${person.email}) hat bei der Anmeldung in Kontext eine zweite Stufe eingerichtet: ${METHOD[method]}.`,
  "",
  "Bis dahin reichte für dieses Konto das Passwort. Fragen Sie im Zweifel kurz nach, ob es die Person selbst war.",
  "",
  "War sie es nicht: Unter Einstellungen → Mitarbeiter zuerst das Passwort und dann die zweite Stufe der Person zurücksetzen.",
  "",
  url,
];

const KIND: Record<NewAppPassword["kind"], string> = {
  AppPassword: "ein App-Passwort",
  ApiKey: "ein API-Schlüssel",
};

/** Was die Person dagegen tut; einen API-Schlüssel zeigt Kontext nicht. */
const REVOKE: Record<NewAppPassword["kind"], string> = {
  AppPassword:
    "Ändern Sie es in Kontext unter Einstellungen → Passwort und Sicherheit und widerrufen Sie dort unter „Mailprogramme und Handys“ auch das App-Passwort. Geben Sie bitte auch Ihrer Firmenverwaltung Bescheid.",
  ApiKey:
    "Ändern Sie es in Kontext unter Einstellungen → Passwort und Sicherheit und melden Sie sich gleich bei Ihrer Firmenverwaltung: Den Schlüssel kann nur löschen, wer den Mailserver betreibt.",
};

const appPasswordToPerson = (person: Employee, { kind, name }: NewAppPassword, url: string) => [
  `Für Ihr Konto ${person.email} wurde ${KIND[kind]} angelegt: „${name}“. Damit kommt ein Mailprogramm oder Handy ohne Ihr Passwort an Ihre Mails.`,
  "",
  "Waren Sie das, ist nichts zu tun.",
  "",
  `Waren Sie es nicht, kennt jemand Ihr Passwort. ${REVOKE[kind]}`,
  "",
  url,
];

const appPasswordToAdmin = (person: Employee, { kind, name }: NewAppPassword, url: string) => [
  `Für ${person.fullName} (${person.email}) wurde ${KIND[kind]} angelegt: „${name}“. Die Person hat noch keine zweite Stufe; in Kontext geht das dann nicht mehr, es entstand direkt am Mailserver.`,
  "",
  "Fragen Sie nach, ob es die Person selbst war. Wenn nicht, kennt jemand das Passwort:",
  "",
  "1. Unter Einstellungen → Mitarbeiter ein neues Passwort vergeben.",
  `2. ${KIND[kind] === KIND.ApiKey ? "Den Schlüssel" : "Das App-Passwort"} löschen lassen, es gilt sonst weiter: am Mailserver durch den Betreiber${kind === "AppPassword" ? ", oder durch die Person unter Einstellungen → Zugänge, sobald sie eine zweite Stufe hat" : ""}.`,
  "",
  url,
];

export const createNotices = (deps: NoticeDeps) => {
  const { audit, employees, importer, publicUrl, now = () => new Date() } = deps;

  const deliver = async (to: Employee, subject: string, lines: string[]) => {
    const inbox = (await importer.folders(to.id)).find(({ role }) => role === "inbox");
    if (!inbox) throw new Error(`Kein Posteingang für ${to.email}`);
    const at = now();
    const { failed } = await importer.importMails(to.id, [
      {
        raw: mailOf(to.email, subject, lines, at),
        mailboxId: inbox.id,
        keywords: {},
        receivedAt: at.toISOString().replace(/\.\d+Z$/, "Z"),
      },
    ]);
    if (failed.length) throw new Error(`${to.email}: ${failed.join(", ")}`);
  };

  type Text = { subject: string; lines: string[] };
  /** An die Person und, mit `toAdmins`, an jede andere aktive Firmenverwaltung. */
  const tell = async (people: Employee[], person: Employee, own: Text, toAdmins: Text | null) => {
    const admins = toAdmins
      ? people.filter(({ id, admin, active }) => admin && active && id !== person.id)
      : [];
    const sent = await Promise.allSettled([
      deliver(person, own.subject, own.lines),
      ...admins.map((admin) => deliver(admin, toAdmins!.subject, toAdmins!.lines)),
    ]);
    const problems = sent.flatMap((one) => (one.status === "rejected" ? [String(one.reason)] : []));
    if (problems.length) throw new Error(problems.join("; "));
  };

  const find = async (email: string) => {
    const people = await employees();
    return {
      people,
      person: people.find((one) => one.email.toLowerCase() === email.toLowerCase()),
    };
  };

  return {
    /** `locked`: Die Person kam ohne zweite Stufe nicht mehr hinein. */
    setup: async (email: string, method: Method, locked: boolean): Promise<void> => {
      const { people, person } = await find(email);
      const party = { id: person?.id ?? "", name: person?.fullName ?? "", email };
      await audit.add({
        actor: party,
        action: "access.secondStepSetup",
        targets: [party],
        details: [{ field: "secondStep", value: method }],
      });
      // Ein Konto außerhalb der Firmenverwaltung (etwa das des Betreibers) steht nur im Protokoll.
      if (!person) return;
      await tell(
        people,
        person,
        {
          subject: "Zweite Stufe für Ihr Konto eingerichtet",
          lines: toPerson(person, method, publicUrl),
        },
        locked
          ? {
              subject: `${person.fullName} hat eine zweite Stufe eingerichtet`,
              lines: toAdmin(person, method, publicUrl),
            }
          : null,
      );
    },
    /** `suspicious`: Es entstand an Kontext vorbei, nach dem Stichtag und ohne zweite Stufe. */
    appPassword: async (
      email: string,
      { kind, name }: NewAppPassword,
      suspicious: boolean,
    ): Promise<void> => {
      const { people, person } = await find(email);
      // Mit Schlüsseln arbeiten auch die Konten des Betreibers und Kontexts eigenes.
      if (!person) return;
      // Den Namen bestimmt, wer es anlegt.
      const added = { kind, name: name.replace(/\s+/g, " ").trim().slice(0, 100) };
      const party = { id: person.id, name: person.fullName, email };
      await audit.add({
        actor: party,
        action: "access.appPassword",
        targets: [party],
        details: [{ field: "name", value: added.name }],
      });
      await tell(
        people,
        person,
        {
          subject: "Neues App-Passwort für Ihr Konto",
          lines: appPasswordToPerson(person, added, publicUrl),
        },
        suspicious
          ? {
              subject: `Neues App-Passwort für ${person.fullName} ohne zweite Stufe`,
              lines: appPasswordToAdmin(person, added, publicUrl),
            }
          : null,
      );
    },
  };
};
