// @vitest-environment node

import type { ImapFlow } from "imapflow";
import { describe, expect, it, vi } from "vitest";
import { openImap, sourceOf, uidSet } from "./imap-source";

describe("uidSet", () => {
  it("sends runs of UIDs as ranges, so thousands of mails stay a short line", () => {
    expect(uidSet([5, 2, 3, 4, 9, 11, 12])).toBe("2:5,9,11:12");
    expect(uidSet(Array.from({ length: 5000 }, (_, i) => i + 2))).toBe("2:5001");
    expect(uidSet([7, 7])).toBe("7");
    expect(uidSet([])).toBe("");
  });
});

/** Ein IMAP-Server, der jede FETCH-Zeile festhält und die Mails absteigend liefert. */
const fakeClient = () => {
  const fetched: string[] = [];
  const range = (set: string) =>
    set.split(",").flatMap((part) => {
      const [from, to = from] = part.split(":").map(Number) as [number, number?];
      return Array.from({ length: to! - from + 1 }, (_, i) => from + i);
    });
  const client = {
    getMailboxLock: async () => ({ release: () => {} }),
    async *fetch(set: string) {
      fetched.push(set);
      for (const uid of range(set).reverse())
        yield { uid, flags: new Set<string>(), size: 10, source: Buffer.from(`mail ${uid}`) };
    },
  } as unknown as ImapFlow;
  return { client, fetched };
};

describe("reading a folder", () => {
  it("asks for the heads of a big first run in short FETCH lines and returns them by UID", async () => {
    const { client, fetched } = fakeClient();
    const uids = [...Array.from({ length: 1200 }, (_, i) => i + 1), 1500];

    const heads = await sourceOf(client).heads("INBOX", uids);

    expect(fetched).toEqual(["1:500", "501:1000", "1001:1200,1500"]);
    expect(heads.map((head) => head.uid)).toEqual(uids);
  });

  it("asks for the sources as ranges too", async () => {
    const { client, fetched } = fakeClient();

    const sources = await sourceOf(client).sources("INBOX", [3, 4, 5, 9]);

    expect(fetched).toEqual(["3:5,9"]);
    expect([...sources.keys()].sort()).toEqual([3, 4, 5, 9]);
  });
});

describe("opening a mailbox", () => {
  it("never connects to a server inside the network", async () => {
    const pin = vi.fn(async () => null);
    const opened = await openImap(
      { host: "imap.rebind.test", port: 993 },
      { user: "a", password: "b" },
      false,
      pin,
    );
    expect(pin).toHaveBeenCalledWith("imap.rebind.test");
    expect(opened).toMatchObject({ ok: false, error: { reason: "outside" } });
  });

  it("Angriff: ohne STARTTLS-Angebot bricht openImap vor LOGIN ab (kein Klartext-Passwort)", async () => {
    const { createServer } = await import("node:net");
    const commands: string[] = [];
    const sockets = new Set<import("node:net").Socket>();
    const fake = createServer((socket) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
      socket.write("* OK [CAPABILITY IMAP4rev1 AUTH=PLAIN] fake IMAP\r\n");
      socket.on("data", (chunk) => {
        for (const line of chunk.toString().split("\r\n").filter(Boolean)) {
          commands.push(line);
          const tag = line.split(" ")[0] ?? "*";
          if (/\bCAPABILITY\b/i.test(line)) {
            socket.write(`* CAPABILITY IMAP4rev1 AUTH=PLAIN\r\n${tag} OK CAPABILITY\r\n`);
          } else if (/\bSTARTTLS\b/i.test(line)) {
            socket.write(`${tag} BAD STARTTLS stripped\r\n`);
          } else {
            socket.write(`${tag} NO nope\r\n`);
          }
        }
      });
    });
    await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = fake.address() as { port: number };
      const opened = await openImap(
        { host: "imap.example.test", port },
        { user: "jonas@example.test", password: "secret" },
        false,
        async () => ({ address: "127.0.0.1", servername: "imap.example.test" }),
      );
      expect(opened.ok).toBe(false);
      expect(commands.some((c) => /\b(LOGIN|AUTHENTICATE)\b/i.test(c))).toBe(false);
    } finally {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => fake.close(resolve));
    }
  });
});
