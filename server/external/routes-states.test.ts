// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createFailureLimit } from "../failures";
import { createExternalRoutes, type ExternalDeps } from "./routes";

// The provider: the inbox with mails 1–3, "Kunden" with 5 and 7, Gmail's spam (not fetched).
vi.mock("../migration/imap-source", () => ({
  openImap: vi.fn(async () => ({
    ok: true,
    value: {
      folders: async () => [
        { path: "INBOX", delimiter: "/", flags: [] },
        { path: "Kunden", delimiter: "/", flags: [] },
        { path: "[Gmail]/Spam", delimiter: "/", specialUse: "\\Junk", flags: [] },
      ],
      newUids: async (path: string) => ({
        uidValidity: path === "Kunden" ? "9" : "4",
        uids: path === "Kunden" ? [5, 7] : [1, 2, 3],
      }),
      close: async () => {},
    },
  })),
}));

const connect = async (extra: Record<string, unknown>) => {
  const create = vi.fn(async (input: Record<string, unknown>) => ({ ...input, id: "neu" }));
  const app = createExternalRoutes({
    store: { listFor: async () => [], create },
    infoOf: async () => ({
      sessionId: "s",
      name: "Jonas",
      accounts: [{ id: "jonas", isPersonal: true, isReadOnly: false }],
    }),
    smtp: { check: vi.fn(async () => ({ ok: true })) },
    failures: createFailureLimit(3, 60_000),
    sealer: { seal: async (text: string) => text, open: async (text: string) => text },
    fetcher: { enqueue: vi.fn(async () => {}) },
  } as unknown as ExternalDeps);
  const response = await app.request("/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      provider: "other",
      email: "jonas@privat.test",
      password: "geheim",
      imapHost: "imap.privat.test",
      smtpHost: "smtp.privat.test",
      ...extra,
    }),
  });
  expect(response.status).toBe(201);
  return create.mock.calls[0]![0];
};

describe("connecting with all folders", () => {
  it("starts every fetched folder after what is in it now", async () => {
    const created = await connect({ allFolders: true });
    expect(created).toMatchObject({
      allFolders: true,
      state: {
        INBOX: { uidValidity: "4", lastUid: 3 },
        Kunden: { uidValidity: "9", lastUid: 7 },
      },
    });
    expect(Object.keys(created.state as object)).toEqual(["INBOX", "Kunden"]);
  });

  it("starts at nothing when the old mail is to come too", async () => {
    const created = await connect({ allFolders: true, importExisting: true });
    expect(created).toMatchObject({ allFolders: true });
    expect(created.state).toEqual({});
  });
});
