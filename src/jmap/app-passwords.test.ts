import { describe, expect, it } from "vitest";
import {
  createMailAppPassword,
  listMailAppPasswords,
  revokeMailAppPassword,
} from "./app-passwords";
import type { JmapClient } from "./client";

const answering = (answer: (method: string) => unknown) => {
  const calls: [string, Record<string, unknown>][] = [];
  const client = {
    call: async (method: string, args: Record<string, unknown>) => {
      calls.push([method, args]);
      return answer(method);
    },
  } as unknown as JmapClient;
  return { client, calls };
};

describe("App-Passwörter bei Stalwart", () => {
  it("kommen das neueste zuerst", async () => {
    const { client } = answering(() => ({
      list: [
        { id: "a", description: "Handy", createdAt: "2026-10-02T08:00:00Z" },
        { id: "b", description: "Outlook", createdAt: "2026-12-02T08:00:00Z" },
      ],
    }));
    expect((await listMailAppPasswords(client)).map(({ id }) => id)).toEqual(["b", "a"]);
  });

  it("bekommen die Rechte des Kontos; das Passwort steht nur in dieser Antwort", async () => {
    const { client, calls } = answering(() => ({ created: { a: { id: "c", secret: "app_x" } } }));
    expect(await createMailAppPassword(client, "Outlook")).toBe("app_x");
    expect(calls).toEqual([
      [
        "x:AppPassword/set",
        {
          create: {
            a: { description: "Outlook", permissions: { "@type": "Inherit" }, allowedIps: {} },
          },
        },
      ],
    ]);
  });

  it("melden, wenn Stalwart keins mehr anlegt", async () => {
    const { client } = answering(() => ({
      notCreated: { a: { type: "overQuota", description: "Limit erreicht" } },
    }));
    await expect(createMailAppPassword(client, "Outlook")).rejects.toThrow("Limit erreicht");
  });

  it("lassen sich einzeln widerrufen", async () => {
    const { client, calls } = answering(() => ({ destroyed: ["c"] }));
    await revokeMailAppPassword(client, "c");
    expect(calls[0]?.[1]).toEqual({ destroy: ["c"] });
  });
});
