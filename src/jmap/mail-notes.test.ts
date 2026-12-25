import { describe, expect, it } from "vitest";
import type { MailNote } from "@/lib/mail-notes";
import type { JmapClient } from "./client";
import { setNote } from "./mail-notes";

const note: MailNote = { id: "n1", by: "anna", at: "2026-12-01T10:00:00Z", text: "Kulanz" };

/** Ein Server, der die ersten Versuche mit diesem Fehler ablehnt. */
const refusing = (times: number, type: string) => {
  const asked: unknown[] = [];
  const call = async (_name: string, args: unknown) => {
    asked.push(args);
    return asked.length <= times
      ? { notUpdated: { m: { type, description: "abgelehnt" } } }
      : { updated: { m: null } };
  };
  return { client: { call } as unknown as JmapClient, asked };
};

describe("setNote", () => {
  it("versucht es wieder, wenn gerade jemand anderes an derselben Mail schrieb", async () => {
    // Stalwart 1.3.2 lehnt dann mit „forbidden“ ab: „Another process modified this message“.
    const { client, asked } = refusing(3, "forbidden");
    await setNote(client, "info", "m", "n1", note, 0);
    expect(asked).toHaveLength(4);
  });

  it("gibt irgendwann auf, wenn das Recht wirklich fehlt", async () => {
    const { client, asked } = refusing(1000, "forbidden");
    await expect(setNote(client, "info", "m", "n1", note, 0)).rejects.toThrow("abgelehnt");
    expect(asked.length).toBeLessThan(15);
  });

  it("versucht es bei anderen Fehlern nicht noch einmal", async () => {
    const { client, asked } = refusing(1000, "invalidProperties");
    await expect(setNote(client, "info", "m", "n1", note, 0)).rejects.toThrow("abgelehnt");
    expect(asked).toHaveLength(1);
  });
});
