// @vitest-environment node
import type { ServerWebSocket } from "bun";
import type { WSContext } from "hono/ws";
import { describe, expect, it } from "vitest";
import { websocket } from "./bun-ws";

describe("Bun WebSocket-Adapter (server/phone/bun-ws.ts)", () => {
  it("liest readyState live vom zugrundeliegenden Socket statt als Schnappschuss", () => {
    let captured: WSContext | undefined;
    const fake = {
      readyState: 1,
      data: {
        url: new URL("http://localhost/ws"),
        protocol: "",
        events: {
          onOpen: (_event: Event, ws: WSContext) => {
            captured = ws;
          },
        },
      },
      send: () => 0,
      close: () => {},
    } as unknown as ServerWebSocket<never>;

    websocket.open?.(fake);
    expect(captured?.readyState).toBe(1);
    (fake as unknown as { readyState: number }).readyState = 3;
    expect(captured?.readyState).toBe(3);
  });

  it("reicht bei einer Binärnachricht nur den Ausschnitt (byteOffset/byteLength) weiter", () => {
    let received: unknown;
    const fake = {
      readyState: 1,
      data: {
        url: new URL("http://localhost/ws"),
        protocol: "",
        events: {
          onMessage: (event: { data: unknown }) => {
            received = event.data;
          },
        },
      },
      send: () => 0,
      close: () => {},
    } as unknown as ServerWebSocket<never>;

    const pool = new Uint8Array([99, 10, 20, 30, 88]);
    const slice = Buffer.from(pool.buffer, 1, 3);
    websocket.message?.(fake, slice);

    expect(received).toBeInstanceOf(ArrayBuffer);
    expect(Array.from(new Uint8Array(received as ArrayBuffer))).toEqual([10, 20, 30]);
  });
});
