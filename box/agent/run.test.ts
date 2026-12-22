// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoxConfig, ToBox } from "../../server/model/phone-protocol";
import * as link from "./link";
import type { Pbx, PbxEvents } from "./pbx";
import { runBox } from "./run";

const config = { numbers: [] } as unknown as BoxConfig;
const credentials = { url: "https://k.de", boxId: "b", token: "t" };

/** Eine Box, deren Anlage und Verbindung nur aufschreiben, was sie hören. */
const start = async ({ early, refuse }: { early?: [boolean, string]; refuse?: string } = {}) => {
  const heard: unknown[][] = [];
  const connected = { now: false };
  const commands: ((command: ToBox) => void)[] = [];
  const events: PbxEvents[] = [];
  vi.spyOn(link, "connect").mockImplementation((_credentials, { onCommand }) => {
    commands.push(onCommand);
    return {
      event: (event) => heard.push(["event", event]),
      status: (...status) => heard.push(["status", ...status]),
      applied: (...applied) => heard.push(["applied", ...applied]),
      connected: () => connected.now,
      close: () => {},
    };
  });
  const box = await runBox({
    credentials,
    version: "1",
    makePbx: async (given) => {
      events.push(given);
      if (early) given.onRegistration(...early);
      return {
        apply: async () => {
          if (refuse) throw new Error(refuse);
        },
        hangup: async () => {
          throw new Error("Kein Kanal");
        },
      } as unknown as Pbx;
    },
  });
  const command = async (one: ToBox) => {
    commands[0]!(one);
    await new Promise((done) => setTimeout(done));
  };
  return { box, heard, connected, command, events: events[0]! };
};

afterEach(() => vi.restoreAllMocks());

describe("runBox", () => {
  it("knows nothing before the first report", async () => {
    const { box, heard } = await start();
    expect(box.state()).toEqual({
      connected: false,
      registered: false,
      detail: "",
      configVersion: null,
      error: null,
    });
    expect(heard).toEqual([]);
  });

  it("sends a registration from before the link with the first connection", async () => {
    const { box, heard } = await start({ early: [true, "Registered"] });
    expect(heard).toEqual([["status", true, "Registered"]]);
    expect(box.state()).toMatchObject({ registered: true, detail: "Registered" });
  });

  it("follows registration, connection and configuration, each without losing the others", async () => {
    const { box, heard, connected, command, events } = await start();
    events.onRegistration(true, "Registered");
    await command({ type: "config", version: 3, config } as ToBox);
    connected.now = true;
    expect(box.state()).toEqual({
      connected: true,
      registered: true,
      detail: "Registered",
      configVersion: 3,
      error: null,
    });
    expect(box.config()).toBe(config);
    expect(heard).toEqual([
      ["status", true, "Registered"],
      ["applied", 3],
    ]);
    events.onRegistration(false, "Rejected");
    expect(box.state()).toMatchObject({ registered: false, detail: "Rejected", configVersion: 3 });
  });

  it("keeps the last error until a configuration is applied", async () => {
    const { box, heard, command } = await start();
    await command({ type: "hangup", call: "1" } as ToBox);
    expect(box.state()).toMatchObject({ error: "Kein Kanal", configVersion: null });
    await command({ type: "config", version: 4, config } as ToBox);
    expect(box.state()).toMatchObject({ error: null, configVersion: 4 });
    expect(heard).toEqual([["applied", 4]]);
  });

  it("reports a refused configuration and keeps the version in use", async () => {
    const { box, heard, command } = await start({ refuse: "core reload" });
    await command({ type: "config", version: 5, config } as ToBox);
    expect(box.state()).toMatchObject({ error: "core reload", configVersion: null });
    expect(heard).toEqual([["applied", 5, "core reload"]]);
  });
});
