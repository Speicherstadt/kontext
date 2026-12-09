// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createFailureLimit } from "../failures";
import { createExternalRoutes, type ExternalDeps } from "./routes";

/** The folders the provider refuses to open, the way imapflow reports it. */
const refused = vi.hoisted(() => ({ paths: new Set(["Kaputt"]) }));

// The provider lets the person in, lists two folders and refuses to open one of them (as Gmail or
// Dovecot do with a folder that is listed but cannot be selected).
vi.mock("../migration/imap-source", async (original) => ({
  ...(await original<typeof import("../migration/imap-source")>()),
  openImap: vi.fn(async () => ({
    ok: true,
    value: {
      folders: async () => [
        { path: "INBOX", delimiter: "/", flags: [] },
        { path: "Kaputt", delimiter: "/", flags: [] },
      ],
      newUids: async (path: string) => {
        if (refused.paths.has(path))
          throw Object.assign(new Error("Command failed"), {
            responseStatus: "NO",
            responseText: "[NONEXISTENT] Unknown Mailbox",
          });
        return { uidValidity: "1", uids: [1, 2, 3] };
      },
      close: async () => {},
    },
  })),
}));

const connect = async () => {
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
      allFolders: true,
    }),
  });

  return { response, create };
};

describe("connecting with all folders while the provider refuses a folder", () => {
  it("connects anyway, as the fetcher skips such a folder", async () => {
    const { response, create } = await connect();
    expect(response.status).toBe(201);
    expect(create).toHaveBeenCalledOnce();
  });

  it("says why when it is the inbox, without which nothing works", async () => {
    refused.paths = new Set(["INBOX"]);
    try {
      const { response, create } = await connect();
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error:
          "Der Posteingang lässt sich nicht öffnen: Command failed (NO [NONEXISTENT] Unknown Mailbox).",
      });
      expect(create).not.toHaveBeenCalled();
    } finally {
      refused.paths = new Set(["Kaputt"]);
    }
  });
});
