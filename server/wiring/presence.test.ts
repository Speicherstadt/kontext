// @vitest-environment node
/** Die Erreichbarkeit, wie der Server sie zusammensetzt: Neustart, zweite Stufe, Telefonie. */
import type { ServerWebSocket } from "bun";
import { Hono } from "hono";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSealer } from "../crypto";
import { createHub, type LiveEvent } from "../live/hub";
import { phoneRoom } from "../model/phone";
import type { ToBox } from "../model/phone-protocol";
import { createPhone, type PhoneSetup, websocket } from "../phone/setup";
import { createPhoneStore } from "../phone/store";
import { createPresenceStore } from "../presence/store";
import { createPushStore } from "../push/store";
import { createSecondStepGate } from "../second-step-gate/gate";
import { saveDuty } from "../second-step-gate/policy";
import { addSession, testDatabase } from "../test-database";
import { mountPresence } from "./presence";

beforeEach(() => void vi.stubGlobal("fetch", async () => new Response(null, { status: 503 })));
afterEach(() => vi.unstubAllGlobals());

const setup = () => {
  const { sqlite, db } = testDatabase();
  const hub = createHub();
  const heard: LiveEvent[] = [];
  hub.subscribe({ me: "max", accountIds: ["max"] }, (event) => heard.push(event));
  const start = () =>
    mountPresence(new Hono(), {
      db,
      hub,
      gate: createSecondStepGate(db),
      session: { accountsOf: async () => null } as never,
    });
  return { sqlite, db, hub, heard, start };
};

it("ein Status von vor dem Neustart läuft danach trotzdem ab", async () => {
  const { db, heard, start } = setup();
  const until = new Date(Date.now() + 200).toISOString();
  await createPresenceStore(db).setStatus({ memberId: "anna", mode: "away", until });
  start();
  await vi.waitFor(() => expect(heard.at(-1)).toMatchObject({ type: "people", statuses: [] }));
});

it("ein Handy ohne zweite Stufe zählt ab dem Stichtag nicht mehr", async () => {
  const { sqlite, db, start } = setup();
  const push = createPushStore(db);
  for (const [user, mark] of [
    ["anna", "code"],
    ["jonas", null],
  ] as const) {
    addSession(sqlite, { id: user, user, mark });
    await push.save({ endpoint: user, keys: { p256dh: "p", auth: "a" } }, user, user);
  }
  sqlite.prepare("UPDATE session SET user_agent = 'Mozilla/5.0 (iPhone)'").run();
  const presence = start();
  expect((await presence.people()).onMobile.sort()).toEqual(["anna", "jonas"]);
  await saveDuty(db, { from: "2020-01-01T00:00:00.000Z" });
  expect((await presence.people()).onMobile).toEqual(["anna"]);
});

const withPhone = async () => {
  const world = setup();
  const presence = world.start();
  const sealer = await createSealer("test-secret-only-for-tests-0123456789", "phone");
  const store = createPhoneStore(world.db, sealer);
  const phone = createPhone({
    db: world.db,
    sealer,
    hub: world.hub,
    presence,
    livekit: { url: "http://livekit.test", apiKey: "key", apiSecret: "s".repeat(32) },
    publicUrl: null,
    trunkHost: "kontext.test",
    trunkPort: 5060,
    viewerOf: async () => null,
    nameOf: async () => "",
    dir: "/nirgends",
    importMessage: async () => ({}) as never,
  } satisfies PhoneSetup);
  return { ...world, presence, store, phone };
};

it("wer im Raum eines Anrufs ist, telefoniert für alle", async () => {
  const { heard, phone, presence } = await withPhone();
  phone.onRoomEvent({
    event: "participant_joined",
    room: { name: phoneRoom("r1") },
    participant: { identity: "anna" },
  });
  await vi.waitFor(() => expect(heard.at(-1)).toMatchObject({ type: "people", onCall: ["anna"] }));
  expect((await presence.people()).onCall).toEqual(["anna"]);
});

it("das Tischtelefon verstummt, sobald jemand „Bitte nicht stören“ wählt", async () => {
  const { phone, presence, store } = await withPhone();
  const desk = { label: "Anna", mac: "000413a1b2c4", extension: "22", password: "p" };
  const deskPhones = [{ ...desk, id: "anna", member: "anna" }];
  const line = { registrar: "fritz.box", username: "kontext", password: "geheim" };
  await store.saveSettings({ ...(await store.settings()), line, ring: ["anna"], deskPhones });
  const { code } = await store.startPairing("Büro");
  const { token } = (await store.pair(code))!;
  const sent: ToBox[] = [];
  const upgrade = (_request: Request, { data }: { data: never }) => {
    const socket = { readyState: 1, data, send: (text: string) => sent.push(JSON.parse(text)) };
    websocket.open!(socket as unknown as ServerWebSocket<never>);
    return true;
  };
  const headers = { authorization: `Bearer ${token}`, upgrade: "websocket" };
  await phone.routes.request("/box", { headers }, { upgrade });
  const lines = () =>
    sent.flatMap((message) => (message.type === "config" ? [message] : [])).at(-1)?.config
      .deskPhones[0]?.lines;
  await vi.waitFor(() => expect(lines()?.length).toBeGreaterThan(0));
  await presence.setStatus({ memberId: "anna", mode: "dnd", until: null });
  await vi.waitFor(() => expect(lines()).toEqual([]));
});
