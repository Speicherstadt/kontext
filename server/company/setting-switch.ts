/**
 * Ein Schalter der Verwaltung, der eine Einstellung von Stalwart an- und abschaltet (ein
 * `singleton` mit einem Wahrheitswert) und die Einstellungen mit `ReloadSettings` neu lädt: Exchange
 * (exchange.ts) und die Kalender-Links für Externe (calendar-links.ts).
 */
import { Hono } from "hono";
import { z } from "zod";
import type { Result } from "./accounts";
import { bad, bodyOf, type Env, noted } from "./context";
import { afterWrite, type Invocation, resultOf, type SetResult } from "./management";

type Request = (methodCalls: Invocation[]) => Promise<Invocation[]>;

export type SwitchView = { known: boolean; enabled: boolean };

const UNKNOWN: SwitchView = { known: false, enabled: false };

/** `object` wie „x:Exchange“, `property` der Wahrheitswert darin. */
export const createSettingSwitch = (request: Request, object: string, property: string) => {
  const set = async (method: string, args: Record<string, unknown>): Promise<Result<null>> => {
    try {
      return resultOf((await request([[method, args, "0"]]))[0]![1] as SetResult);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };

  /**
   * `known: false`, wenn dem Server-Schlüssel die Rechte fehlen (Einrichtungsbefehl nicht erneut
   * gelaufen) oder Stalwart die Einstellung noch nicht kennt.
   */
  const read = async (): Promise<SwitchView> => {
    try {
      const [response] = await request([
        [`${object}/get`, { ids: ["singleton"], properties: [property] }, "e"],
      ]);
      const enabled = (response![1].list as Record<string, unknown>[])[0]?.[property];
      return typeof enabled === "boolean" ? { known: true, enabled } : UNKNOWN;
    } catch {
      return UNKNOWN;
    }
  };

  /** Stalwart liest seine Einstellungen beim Start und bei `ReloadSettings`. */
  const setEnabled = async (enabled: boolean): Promise<Result<null>> => {
    const changed = await set(`${object}/set`, { update: { singleton: { [property]: enabled } } });
    if (!changed.ok) return changed;
    return afterWrite(set("x:Action/set", { create: { r: { "@type": "ReloadSettings" } } }));
  };

  return { read, setEnabled };
};

export type SettingSwitch = ReturnType<typeof createSettingSwitch>;

export const settingSwitchRoutes = (setting: SettingSwitch) => {
  const app = new Hono<Env>();
  app.get("/", async (c) => c.json(await setting.read()));
  app.put("/", async (c) => {
    const body = await bodyOf(c, z.object({ enabled: z.boolean() }));
    if (!body) return bad("Angaben unvollständig.");
    const result = noted(c, await setting.setEnabled(body.enabled));
    return result.ok ? c.json(await setting.read()) : bad(result.error);
  });
  return app;
};
