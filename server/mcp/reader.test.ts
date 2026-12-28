// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { CAPABILITIES, type JmapClient } from "@/jmap/client";
import { createReader } from "./reader";
import type { TaskApi } from "./writer";

const account = {
  name: "jonas@weber-haustechnik.test",
  isPersonal: true,
  isReadOnly: false,
  accountCapabilities: { [CAPABILITIES.mail]: {} },
};

const reader = (mails: object[]) => {
  const call = vi.fn(async () => ({ list: mails }));
  const client = {
    getSession: async () => ({ accounts: { d: account } }),
    call,
    download: async () => new Blob(["Hallo"]),
  } as unknown as JmapClient;
  return { call, reader: createReader({ client, taskApi: {} as TaskApi }) };
};

const mail = {
  id: "m1",
  attachments: [{ partId: "2", blobId: "b", size: 5, type: "text/plain", name: "a.txt" }],
};

describe("reading a mail's attachment", () => {
  it("reads it from the person's own account", async () => {
    const found = await reader([mail]).reader.readAttachment("d", "m1", "2", 500);
    expect(found).toMatchObject({ name: "a.txt", text: "Hallo" });
  });

  it("refuses an account that is not in the session, without asking for the mail", async () => {
    const { reader: agent, call } = reader([mail]);
    await expect(agent.readAttachment("x", "m1", "2", 500)).rejects.toThrow("Unbekanntes Konto");
    expect(call).not.toHaveBeenCalled();
  });

  it("says that a mail is not there", async () => {
    await expect(reader([]).reader.readAttachment("d", "m9", "2", 500)).rejects.toThrow(
      "Mail nicht gefunden",
    );
  });
});
