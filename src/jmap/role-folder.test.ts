import { describe, expect, it } from "vitest";
import type { JmapClient } from "./client";
import { snoozedFolder } from "./role-folder";
import { scheduledFolder } from "./scheduled";
import type { Mailbox } from "./types";

const READ = { mayReadItems: true };

/** Ein Postfach, dessen Ordner je mit einer anderen Person geteilt sind; `created` ist der neue. */
const account = (names: Record<string, string> = {}, shareWith?: null) => {
  const mailboxes = ["inbox", "sent"].map((role) => ({
    id: role,
    role,
    name: names[role] ?? role,
    parentId: null,
  })) as Mailbox[];
  const created: Record<string, unknown>[] = [];
  const client = {
    call: async (method: string, args: { ids: string[]; create: { m: object } }) => {
      if (method === "Mailbox/get")
        return {
          list: args.ids.map((id) => ({
            id,
            shareWith: shareWith === null ? null : { [`sieht-${id}`]: READ },
          })),
        };
      created.push(args.create.m as Record<string, unknown>);
      return { created: { m: { id: "neu" } } };
    },
  } as unknown as JmapClient;
  return { client, mailboxes, created };
};

describe("Ordner, die Kontext beim ersten Mal anlegt", () => {
  it("„Wiedervorlage“ sieht, wer den Posteingang sieht: Dorthin kommen die Mails zurück", async () => {
    const { client, mailboxes, created } = account();
    expect(await snoozedFolder(client, "a", mailboxes)).toBe("neu");
    expect(created).toEqual([
      {
        name: "Wiedervorlage",
        parentId: null,
        role: "snoozed",
        shareWith: { "sieht-inbox": READ },
      },
    ]);
  });

  it("„Geplant“ sieht, wer „Gesendet“ sieht", async () => {
    const { client, mailboxes, created } = account();
    await scheduledFolder(client, "a", mailboxes);
    expect(created).toMatchObject([{ role: "scheduled", shareWith: { "sieht-sent": READ } }]);
  });

  it("teilt nichts, wenn der Posteingang nicht geteilt ist", async () => {
    const { client, mailboxes, created } = account({}, null);
    await snoozedFolder(client, "a", mailboxes);
    expect(created[0]).not.toHaveProperty("shareWith");
  });

  it("weicht einem eigenen Ordner gleichen Namens aus", async () => {
    const { client, mailboxes, created } = account({ sent: "wiedervorlage" });
    await snoozedFolder(client, "a", mailboxes);
    expect(created).toMatchObject([{ name: "Wiedervorlage (Kontext)" }]);
  });

  it("nimmt den Ordner, den es schon gibt", async () => {
    const { client, mailboxes, created } = account();
    const there = { ...mailboxes[0]!, id: "schon", role: "snoozed" };
    expect(await snoozedFolder(client, "a", [...mailboxes, there])).toBe("schon");
    expect(created).toEqual([]);
  });
});
