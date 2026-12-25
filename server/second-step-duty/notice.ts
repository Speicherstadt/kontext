/**
 * Was auf ein Einrichten folgt: ein Eintrag im Protokoll und eine Mail an die Person. Wer nur ein
 * gestohlenes Passwort hat, könnte vor der Person eine eigene zweite Stufe einrichten; verhindern lässt
 * sich das ohne einen zweiten Weg zur Person nicht, aber bemerken. Ab dem Stichtag geht die Mail auch an
 * die Firmenverwaltung: Bis dahin öffnet das Passwort allein ohnehin alles, danach wäre es der Schlüssel,
 * und die Mail an die Person könnte löschen, wer in ihrem Postfach ist.
 */
import type { Employee } from "../company/accounts";
import type { AuditLog } from "../company/audit-log";
import type { MailToImport } from "../migration/mail-import";
import { encodeWord } from "../phone/phone-mail";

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

/** `locked`: Die Person kam ohne zweite Stufe nicht mehr hinein. */
export const createSetupNotice = (deps: NoticeDeps) => {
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

  return async (email: string, method: Method, locked: boolean): Promise<void> => {
    const people = await employees();
    const person = people.find((one) => one.email.toLowerCase() === email.toLowerCase());
    const party = { id: person?.id ?? "", name: person?.fullName ?? "", email };
    await audit.add({
      actor: party,
      action: "access.secondStepSetup",
      targets: [party],
      details: [{ field: "secondStep", value: method }],
    });
    // Ein Konto außerhalb der Firmenverwaltung (etwa das des Betreibers) steht nur im Protokoll.
    if (!person) return;
    const admins = locked
      ? people.filter(({ id, admin, active }) => admin && active && id !== person.id)
      : [];
    const sent = await Promise.allSettled([
      deliver(
        person,
        "Zweite Stufe für Ihr Konto eingerichtet",
        toPerson(person, method, publicUrl),
      ),
      ...admins.map((admin) =>
        deliver(
          admin,
          `${person.fullName} hat eine zweite Stufe eingerichtet`,
          toAdmin(person, method, publicUrl),
        ),
      ),
    ]);
    const problems = sent.flatMap((one) => (one.status === "rejected" ? [String(one.reason)] : []));
    if (problems.length) throw new Error(problems.join("; "));
  };
};
