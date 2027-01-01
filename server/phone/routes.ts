/**
 * /api/phone: the calls one sees, taking a ringing call, dialling, hanging up and notes – and the
 * boxes' own door: pairing with a code (POST /box/pair) and their WebSocket (GET /box, with the
 * token from pairing). A ticket into a phone call's LiveKit room comes with answer and dial.
 */

import { type Context, Hono } from "hono";
import type { UpgradeWebSocket } from "hono/ws";
import { z } from "zod";
import { participantMetadata } from "../calls/calls";
import { joinToken, type LiveKitConfig } from "../calls/livekit";
import type { Viewer } from "../chat/chat";
import { clientIpOf } from "../client-ip";
import { createFailureLimit, type FailureLimit } from "../failures";
import {
  blockSchema,
  canSeeCall,
  dialSchema,
  noteSchema,
  type PhoneCall,
  phoneRoom,
  recordSchema,
  statusSchema,
  transferSchema,
} from "../model/phone";
import { fromBoxSchema, parseMessage } from "../model/phone-protocol";
import { bearer } from "./box-routes";
import { type PhoneFiles, wavResponse } from "./files";
import { everyone } from "./lines";
import { type PhoneService, type Problem, ringPlanOf } from "./service";
import { callStats } from "./stats";
import type { PhoneStore } from "./store";

export type PhoneRouteDeps = {
  service: PhoneService;
  store: PhoneStore;
  livekit: LiveKitConfig;
  publicUrl: string | null;
  viewerOf: (request: Request) => Promise<Viewer | null>;
  nameOf: (request: Request) => Promise<string>;
  upgradeWebSocket: UpgradeWebSocket;
  /** The boxes' file routes (sounds, messages), with their own check of the box's token. */
  boxFiles: Hono<{ Variables: { boxId: string } }>;
  files: Pick<PhoneFiles, "readVoicemail" | "readFax" | "readRecording">;
  /** Wrong pairing codes per caller's address (failures.ts). */
  pairFailures?: FailureLimit;
};

const STATUS: Record<Problem, 400 | 403 | 404 | 409 | 503> = {
  "not-allowed": 403,
  "not-found": 404,
  busy: 409,
  offline: 503,
  "bad-number": 400,
  full: 409,
};

const MESSAGES: Record<Problem, string> = {
  "not-allowed": "Keine Berechtigung",
  "not-found": "Nicht gefunden",
  busy: "Schon angenommen",
  offline: "Telefonbox nicht verbunden",
  "bad-number": "Keine gültige Nummer",
  full: "Die Sperrliste ist voll",
};

const pairSchema = z.object({ code: z.string().trim().min(4).max(20) });

type Env = { Variables: { viewer: Viewer } };

const problem = (result: PhoneCall | Problem): result is Problem => typeof result === "string";

/** Starts or stops recording, only on a clear yes or no: a garbled request must do neither. */
const recordCall =
  (service: Pick<PhoneService, "record">) => async (c: Context<Env, "/calls/:id/record">) => {
    const parsed = recordSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    const result = await service.record(c.req.param("id"), c.get("viewer").me, parsed.data.on);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json({ call: result });
  };

export const createPhoneRoutes = (deps: PhoneRouteDeps) => {
  const { service, store } = deps;
  const app = new Hono<Env>();

  // The boxes: pairing once with the code from the Firmenverwaltung, then their token.
  // Nobody signs in here: wrong codes are counted per address, so nobody tries their way through.
  const pairFailures = deps.pairFailures ?? createFailureLimit(10, 15 * 60_000);
  app.post("/box/pair", async (c) => {
    const client = `client:${clientIpOf(c.req.raw) ?? ""}`;
    if (pairFailures.blocked(client)) {
      return c.json({ error: "Zu viele falsche Codes. Bitte später erneut versuchen." }, 429);
    }
    const parsed = pairSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Code fehlt" }, 400);
    const paired = await store.pair(parsed.data.code);
    if (!paired) {
      pairFailures.failed(client, parsed.data.code.toUpperCase());
      return c.json({ error: "Code ungültig oder abgelaufen" }, 403);
    }
    return c.json(paired);
  });

  app.route("/box/files", deps.boxFiles);

  app.get(
    "/box",
    async (c, next) => {
      const box = await store.boxOfToken(bearer(c.req.raw));
      if (!box) return c.json({ error: "Unbekannte Box" }, 401);
      c.set("viewer", { me: `box:${box.id}`, accountIds: [] });
      await next();
    },
    deps.upgradeWebSocket((c) => {
      const boxId = c.get("viewer").me.slice("box:".length);
      // let: lebt über die Ereignisse des Sockets; `onOpen` legt die Verbindung an, die anderen
      // nutzen sie.
      let connection: ReturnType<PhoneService["connect"]> | null = null;
      return {
        onOpen: (_event, ws) => {
          connection = service.connect(boxId, (message) => ws.send(JSON.stringify(message)));
        },
        onMessage: (event) => {
          const message = parseMessage(fromBoxSchema, String(event.data));
          if (message) void connection?.receive(message).catch(() => undefined);
        },
        onClose: () => connection?.close(),
      };
    }),
  );

  app.use(async (c, next) => {
    const viewer = await deps.viewerOf(c.req.raw);
    if (!viewer) return c.json({ error: "Nicht angemeldet" }, 401);
    c.set("viewer", viewer);
    await next();
  });

  /** The answer for a call one is now in: the call and a ticket into its room. */
  const withTicket = async (request: Request, me: string, call: PhoneCall) => ({
    call,
    url: deps.publicUrl,
    token: await joinToken(deps.livekit, {
      identity: me,
      name: await deps.nameOf(request),
      room: phoneRoom(call.room!),
      metadata: participantMetadata(false),
    }),
  });

  app.get("/", async (c) => {
    const me = c.get("viewer").me;
    return c.json({
      enabled: true,
      allowed: await service.allowed(me),
      colleagues: everyone(await store.settings()).filter((id) => id !== me),
      ringPlan: ringPlanOf(await store.settings()),
      recordingEnabled: (await store.settings()).recording.enabled,
      ...(await service.people()),
      status: await service.statusOf(me),
      online: service.online().length > 0,
      calls: await service.callsOf(me),
    });
  });

  app.post("/dial", async (c) => {
    const me = c.get("viewer").me;
    const parsed = dialSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: MESSAGES["bad-number"] }, 400);
    const result = await service.dial(me, parsed.data.number);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json(await withTicket(c.req.raw, me, result));
  });

  app.post("/calls/:id/answer", async (c) => {
    const me = c.get("viewer").me;
    const result = await service.answer(c.req.param("id"), me);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json(await withTicket(c.req.raw, me, result));
  });

  app.post("/calls/:id/hangup", async (c) => {
    const result = await service.hangup(c.req.param("id"), c.get("viewer").me);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.body(null, 204);
  });

  app.get("/calls/:id/voicemail", async (c) => {
    const call = await store.call(c.req.param("id"));
    if (!call || !canSeeCall(call, c.get("viewer").me))
      return c.json({ error: "Nicht gefunden" }, 404);
    const bytes = await deps.files.readVoicemail(call.id);
    if (!bytes) return c.json({ error: "Nicht gefunden" }, 404);
    return wavResponse(bytes, { "cache-control": "private, max-age=86400" });
  });

  app.get("/stats", async (c) => {
    const me = c.get("viewer").me;
    const days = Math.min(365, Math.max(1, Number(c.req.query("days") ?? 30) || 30));
    const now = new Date();
    const calls = (await store.callsSince(new Date(now.getTime() - days * 86_400_000))).filter(
      (call) => canSeeCall(call, me),
    );
    return c.json(callStats(calls, now, days));
  });

  app.post("/block", async (c) => {
    const parsed = blockSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: MESSAGES["bad-number"] }, 400);
    const result = await service.block(c.get("viewer").me, parsed.data.number);
    if (result !== "ok") return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.body(null, 204);
  });

  app.put("/status", async (c) => {
    const parsed = statusSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    await service.setStatus({ memberId: c.get("viewer").me, ...parsed.data });
    return c.body(null, 204);
  });

  app.post("/calls/:id/door", async (c) => {
    const result = await service.openDoor(c.req.param("id"), c.get("viewer").me);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json({ call: result });
  });

  app.post("/calls/:id/hold", async (c) => {
    const result = await service.hold(c.req.param("id"), c.get("viewer").me);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json({ call: result });
  });

  app.post("/calls/:id/resume", async (c) => {
    const result = await service.resume(c.req.param("id"), c.get("viewer").me);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json({ call: result });
  });

  app.post("/calls/:id/transfer", async (c) => {
    const parsed = transferSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: MESSAGES["bad-number"] }, 400);
    const result = await service.transfer(c.req.param("id"), c.get("viewer").me, parsed.data);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json({ call: result });
  });

  app.post("/calls/:id/transfer/take", async (c) => {
    const me = c.get("viewer").me;
    const result = await service.takeTransfer(c.req.param("id"), me);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json(await withTicket(c.req.raw, me, result));
  });

  app.post("/calls/:id/transfer/cancel", async (c) => {
    const result = await service.cancelTransfer(c.req.param("id"), c.get("viewer").me);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json({ call: result });
  });

  app.post("/calls/:id/record", recordCall(service));

  app.get("/calls/:id/recording", async (c) => {
    const call = await store.call(c.req.param("id"));
    if (!call || !canSeeCall(call, c.get("viewer").me)) {
      return c.json({ error: "Nicht gefunden" }, 404);
    }
    const bytes = await deps.files.readRecording(call.id);
    if (!bytes) return c.json({ error: "Nicht gefunden" }, 404);
    return wavResponse(bytes, { "cache-control": "private, max-age=86400" });
  });

  app.get("/calls/:id/fax", async (c) => {
    const call = await store.call(c.req.param("id"));
    if (!call || !canSeeCall(call, c.get("viewer").me)) {
      return c.json({ error: "Nicht gefunden" }, 404);
    }
    const bytes = await deps.files.readFax(call.id);
    if (!bytes) return c.json({ error: "Nicht gefunden" }, 404);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="Fax-${call.remote.replace(/\D/g, "") || "unbekannt"}.pdf"`,
      },
    });
  });

  app.put("/calls/:id/note", async (c) => {
    const parsed = noteSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    const result = await service.note(c.req.param("id"), c.get("viewer").me, parsed.data.note);
    if (problem(result)) return c.json({ error: MESSAGES[result] }, STATUS[result]);
    return c.json({ call: result });
  });

  return app;
};
