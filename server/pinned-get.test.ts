// @vitest-environment node
/** Antworten, mit denen eine fremde Website den Server treffen könnte; gegen einen eigenen lokalen. */
import { request as plainRequest, type RequestOptions } from "node:http";
import { type AddressInfo, createServer, type Socket } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import { pinnedGet } from "./pinned-get";

// Dieselbe Anfrage ohne TLS: Hier geht es nur darum, was auf sie zurückkommt.
vi.mock("node:https", () => ({
  request: (url: URL, options: RequestOptions, answered: Parameters<typeof plainRequest>[2]) =>
    plainRequest(new URL(url.href.replace(/^https:/, "http:")), options, answered),
}));

const open: { close: () => void }[] = [];
afterEach(() => {
  for (const one of open.splice(0)) one.close();
});

/** Ruft einen Server ab, der auf jede Anfrage genau `raw` antwortet. */
const answered = async (raw: string, timeoutMs = 1000): Promise<Response> => {
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.on("error", () => {});
    socket.once("data", () => socket.write(raw));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  open.push({
    close: () => {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  });
  const { port } = server.address() as AddressInfo;
  return pinnedGet("127.0.0.1")(new URL(`https://opfer.test:${port}/`), {
    redirect: "manual",
    headers: {},
    signal: AbortSignal.timeout(timeoutMs),
  });
};

for (const status of [600, 999])
  it(`scheitert an Status ${status}, statt den Server zu beenden`, async () => {
    await expect(
      answered(`HTTP/1.1 ${status} Nein\r\ncontent-length: 0\r\n\r\n`),
    ).rejects.toThrow();
  });

it("wartet nicht für immer auf einen Server, der das Protokoll wechseln will", async () => {
  await expect(
    answered("HTTP/1.1 101 Switching Protocols\r\nupgrade: x\r\nconnection: upgrade\r\n\r\n", 200),
  ).rejects.toThrow();
});

it("liest eine gewöhnliche Antwort und lässt eine ohne Inhalt leer", async () => {
  const some = await answered("HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nok");
  expect([some.status, await some.text()]).toEqual([200, "ok"]);
  const none = await answered("HTTP/1.1 304 Not Modified\r\n\r\n");
  expect([none.status, none.body]).toEqual([304, null]);
});
