// @vitest-environment node
/** Protokoll und Mail, wenn jemand die zweite Stufe einrichtet. */
import { describe, expect, it } from "vitest";
import type { Employee } from "../company/accounts";
import { createMemoryAudit } from "../company/audit-memory";
import { createSetupNotice } from "./notice";

const person = (id: string, patch: Partial<Employee> = {}) =>
  ({
    id,
    fullName: `Person ${id}`,
    email: `${id}@firma.test`,
    admin: false,
    active: true,
    ...patch,
  }) as Employee;

const setup = ({ failing = "" } = {}) => {
  const { log, entries } = createMemoryAudit();
  const mails: { to: string; text: string }[] = [];
  const notice = createSetupNotice({
    audit: log,
    publicUrl: "https://kontext.firma.test",
    employees: async () => [
      person("anna"),
      person("chef", { admin: true }),
      person("weg", { admin: true, active: false }),
    ],
    importer: {
      folders: async (id) => [
        { id: "sent", role: "sent" },
        { id: `in-${id}`, role: "inbox" },
      ],
      importMails: async (to, [mail]) => {
        if (to === failing) return { failed: ["voll"] };
        const [head = "", body = ""] = new TextDecoder().decode(mail?.raw).split("\r\n\r\n");
        expect(mail?.mailboxId).toBe(`in-${to}`);
        expect(head).toContain(`To: <${to}@firma.test>`);
        mails.push({ to, text: Buffer.from(body, "base64").toString("utf8") });
        return { failed: [] };
      },
    },
  });
  return { notice, entries, mails };
};

describe("Meldung nach dem Einrichten", () => {
  it("steht im Protokoll und geht an die Person", async () => {
    const { notice, entries, mails } = setup();
    await notice("Anna@firma.test", "code", false);
    expect(entries).toMatchObject([
      {
        action: "access.secondStepSetup",
        actor: { id: "anna", name: "Person anna" },
        details: [{ field: "secondStep", value: "code" }],
      },
    ]);
    expect(mails.map(({ to }) => to)).toEqual(["anna"]);
    expect(mails[0]?.text).toContain("Waren Sie es nicht, kennt jemand Ihr Passwort.");
  });

  it("geht ab dem Stichtag auch an jede aktive Firmenverwaltung", async () => {
    const { notice, mails } = setup();
    await notice("anna@firma.test", "passkey", true);
    expect(mails.map(({ to }) => to).sort()).toEqual(["anna", "chef"]);
    expect(mails.find(({ to }) => to === "chef")?.text).toContain("Person anna (anna@firma.test)");
  });

  it("erreicht die anderen auch, wenn eine Zustellung scheitert, und sagt es", async () => {
    const { notice, mails, entries } = setup({ failing: "anna" });
    await expect(notice("anna@firma.test", "code", true)).rejects.toThrow("anna@firma.test: voll");
    expect(mails.map(({ to }) => to)).toEqual(["chef"]);
    expect(entries).toHaveLength(1);
  });

  it("schreibt für ein Konto außerhalb der Firma nur das Protokoll", async () => {
    const { notice, mails, entries } = setup();
    await notice("betrieb@firma.test", "code", true);
    expect(mails).toEqual([]);
    expect(entries).toHaveLength(1);
  });
});
