// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createFailureLimit } from "../failures";
import { createExternalRoutes, type ExternalDeps } from "./routes";

/**
 * Der Posteingang des einen Servers, der die Anmeldung annimmt, und ob seine Verbindung geschlossen
 * wurde.
 */
const inbox = vi.hoisted(() => ({ uids: [3, 9] as number[] | null, closed: 0 }));

// Jede andere Anmeldung wird abgelehnt (der eigene Stalwart der Firma, die Adresse einer
// Kollegin, geratene Passwörter).
vi.mock("../migration/imap-source", async (original) => ({
  ...(await original<typeof import("../migration/imap-source")>()),
  openImap: vi.fn(async (endpoint: { host: string }) => {
    if (endpoint.host === "imap.gut.test") {
      const newUids = async () => {
        if (!inbox.uids) throw new Error("INBOX fehlt");
        return { uidValidity: "7", uids: inbox.uids };
      };
      const close = async () => {
        inbox.closed += 1;
      };
      return { ok: true, value: { newUids, close } };
    }
    return endpoint.host.startsWith("10.")
      ? { ok: false, error: { reason: "outside", message: "Er liegt nicht im Internet." } }
      : { ok: false, error: { reason: "login", message: "Anmeldung abgelehnt" } };
  }),
}));

const setup = () => {
  const smtp = { check: vi.fn(async () => ({ ok: true })) };
  const failures = createFailureLimit(3, 60_000);
  const created: { state: unknown }[] = [];
  const app = createExternalRoutes({
    store: {
      listFor: async () => [],
      create: async (account: { state: unknown }) => {
        created.push(account);
        return { ...account, id: `x${created.length}` };
      },
    },
    fetcher: { enqueue: async () => undefined },
    sealer: { seal: async (text: string) => text },
    infoOf: async () => ({
      sessionId: "s",
      name: "Jonas",
      accounts: [{ id: "jonas", isPersonal: true, isReadOnly: false }],
    }),
    smtp,
    failures,
  } as unknown as ExternalDeps);
  const add = (imapHost: string, password = "geheim", more: object = {}) =>
    app.request("/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "other",
        email: "jonas@privat.test",
        password,
        imapHost,
        smtpHost: imapHost,
        ...more,
      }),
    });
  return { add, smtp, created };
};

describe("adding a mailbox of another provider", () => {
  it("connects to no server inside the network", async () => {
    const { add, smtp } = setup();
    const response = await add("10.89.250.3");
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toContain("nicht im Internet");
    expect(smtp.check).not.toHaveBeenCalled();
  });
});

describe("guessing a password through the form", () => {
  it("stops after a few wrong ones, on any server", async () => {
    const { add } = setup();
    for (const password of ["a", "b", "c"]) {
      expect(
        ((await (await add("mail.firma.de", password)).json()) as { error: string }).error,
      ).toContain("Anmeldung abgelehnt");
    }
    expect(((await (await add("mail.firma.de", "d")).json()) as { error: string }).error).toContain(
      "Zu viele Fehlversuche",
    );
  });
});

describe("a mailbox that takes the login", () => {
  it("starts after the last mail that is in the inbox now, and closes the connection", async () => {
    inbox.uids = [3, 9];
    inbox.closed = 0;
    const { add, created } = setup();
    expect((await add("imap.gut.test")).status).toBe(201);
    expect(created[0]!.state).toEqual({ INBOX: { uidValidity: "7", lastUid: 9 } });
    expect(inbox.closed).toBe(1);
  });

  it("starts at the beginning in an empty inbox, or when the old mail is wanted too", async () => {
    inbox.uids = [];
    const { add, created } = setup();
    await add("imap.gut.test");
    inbox.uids = [3, 9];
    await add("imap.gut.test", "geheim", { email: "zwei@privat.test", importExisting: true });
    expect(created.map((account) => account.state)).toEqual([
      { INBOX: { uidValidity: "7", lastUid: 0 } },
      {},
    ]);
  });

  it("closes the connection also when the inbox cannot be read", async () => {
    inbox.uids = null;
    inbox.closed = 0;
    const { add, smtp, created } = setup();
    const response = await add("imap.gut.test");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Der Posteingang lässt sich nicht öffnen: INBOX fehlt.",
    });
    expect(inbox.closed).toBe(1);
    expect(smtp.check).not.toHaveBeenCalled();
    expect(created).toEqual([]);
  });
});
