/**
 * Bun-WebSocket-Adapter auf `hono/ws` (`hono/bun` entfiel in Hono v5): verbindet Honos
 * `defineWebSocketHelper` mit `Bun.serve`'s `server.upgrade` und dem `websocket`-Handler.
 */
import type { Server, ServerWebSocket, WebSocketHandler } from "bun";
import type { Context } from "hono";
import {
  createWSMessageEvent,
  defineWebSocketHelper,
  WSContext,
  type WSEvents,
  type WSReadyState,
} from "hono/ws";

type SocketData = {
  events: WSEvents<ServerWebSocket<SocketData>>;
  url: URL;
  protocol: string;
};

type BunSocket = ServerWebSocket<SocketData>;

const serverOf = (c: Context): Server<SocketData> | undefined => {
  const env = c.env as { server?: Server<SocketData> } | Server<SocketData> | undefined;
  if (!env || typeof env !== "object") return undefined;
  if ("upgrade" in env) return env;
  return env.server;
};

const contextOf = (ws: BunSocket): WSContext<BunSocket> =>
  new WSContext({
    send: (source, options) => {
      ws.send(source, options?.compress);
    },
    raw: ws,
    get readyState() {
      return ws.readyState as WSReadyState;
    },
    url: ws.data.url,
    protocol: ws.data.protocol,
    close: (code, reason) => {
      ws.close(code, reason);
    },
  });

const runHandler = (ws: BunSocket, handler: () => unknown) => {
  const handleError = (error: unknown) => {
    const onError = ws.data.events.onError;
    if (!onError) throw error;
    const event = Object.assign(new Event("error"), { error });
    onError(event, contextOf(ws));
  };
  try {
    const result = handler();
    if (result instanceof Promise) void result.catch(handleError);
  } catch (error) {
    handleError(error);
  }
};

export const upgradeWebSocket = defineWebSocketHelper<BunSocket>((c, events) => {
  const server = serverOf(c);
  if (!server) throw new TypeError("env has to include the 2nd argument of fetch.");
  const upgraded = server.upgrade(c.req.raw, {
    data: {
      events,
      url: new URL(c.req.url),
      protocol: c.req.header("sec-websocket-protocol")?.split(",")[0]?.trim() ?? "",
    },
  });
  return upgraded ? new Response(null) : undefined;
});

export const websocket: WebSocketHandler<SocketData> = {
  open(ws) {
    const onOpen = ws.data.events.onOpen;
    if (onOpen) runHandler(ws, () => onOpen(new Event("open"), contextOf(ws)));
  },
  close(ws, code, reason) {
    const onClose = ws.data.events.onClose;
    if (onClose)
      runHandler(ws, () => onClose(new CloseEvent("close", { code, reason }), contextOf(ws)));
  },
  message(ws, message) {
    const onMessage = ws.data.events.onMessage;
    if (!onMessage) return;
    const data =
      typeof message === "string"
        ? message
        : message.buffer.slice(message.byteOffset, message.byteOffset + message.byteLength);
    runHandler(ws, () => onMessage(createWSMessageEvent(data), contextOf(ws)));
  },
};
