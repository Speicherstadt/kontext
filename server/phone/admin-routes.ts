/**
 * Firmenverwaltung → Telefonie (/api/company/phone): pair a box, set the box's login at the
 * Telefonanlage and who hears calls ring. Behind the Firmenverwaltung's own check (company admins only).
 */
import { type Context, Hono } from "hono";
import { applied, type Env, type Loaded } from "../company/context";
import { toE164 } from "../model/phone-numbers";
import { randomSecret } from "../secrets";
import {
  blockedInput,
  boxSchema,
  callbacksSchema,
  desksSchema,
  doorInput,
  faxInput,
  hoursInput,
  lineInput,
  linesSchema,
  mailboxSchema,
  menuInput,
  recordingInput,
  ringSchema,
} from "./admin-schemas";
import type { PhoneService } from "./service";
import type { PhoneSettings, PhoneStore } from "./store";

const newLineId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
    "abcdefghijklmnopqrstuvwxyz0123456789".charAt(byte % 36),
  ).join("");

/** A person or a shared mailbox of the company, by its account id. */
const ownerOf = (loaded: Loaded, id: string) =>
  [...loaded.company.employees, ...loaded.company.mailboxes].find((owner) => owner.id === id) ??
  null;

type Save = (c: Context<Env>, settings: PhoneSettings) => Promise<Response>;

/** Speichert und gibt die Einstellungen an die Boxen weiter. */
const createSave =
  (store: PhoneStore, service: PhoneService): Save =>
  async (c, settings) => {
    await store.saveSettings(settings);
    applied(c);
    await service.reconfigure();
    return c.body(null, 204);
  };

const saveLine = async (c: Context<Env>, store: PhoneStore, save: Save) => {
  const parsed = lineInput.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Angaben unvollständig" }, 400);
  const settings = await store.settings();
  const password = parsed.data.password || settings.line?.password;
  if (!password) return c.json({ error: "Passwort fehlt" }, 400);
  if (settings.extraLines.some((line) => line.username === parsed.data.username)) {
    return c.json({ error: "Jeder Benutzername nur einmal" }, 400);
  }
  return save(c, { ...settings, line: { ...parsed.data, password } });
};

export const createPhoneAdminRoutes = ({
  store,
  service,
  sipStatus,
  sounds,
}: {
  store: PhoneStore;
  service: PhoneService;
  /** Whether LiveKit SIP is set up, or why not. */
  sipStatus: () => Promise<{ ok: true } | { ok: false; error: string }>;
  /** The greetings' own routes (admin-sounds.ts). */
  sounds: Hono<Env>;
}) => {
  const app = new Hono<Env>();
  const save = createSave(store, service);
  app.route("/sounds", sounds);

  app.get("/", async (c) => {
    const [settings, boxes, sip] = await Promise.all([
      store.settings(),
      store.boxes(),
      sipStatus(),
    ]);
    const online = service.online();
    return c.json({
      boxes: boxes.map((box) => ({ ...box, online: online.includes(box.id) })),
      line: settings.line
        ? {
            registrar: settings.line.registrar,
            username: settings.line.username,
            hasPassword: true,
            cloud: settings.line.cloud ?? false,
          }
        : null,
      ring: settings.ring,
      extraLines: settings.extraLines.map(({ password: _, ...line }) => line),
      deskPhones: settings.deskPhones.map(({ password: _, ...desk }) => desk),
      ringMode: settings.ringMode,
      ringStepSeconds: settings.ringStepSeconds,
      forward: settings.forward,
      callbackBoard: settings.callbackBoard,
      sounds: settings.sounds,
      mailbox: {
        enabled: settings.mailbox.enabled,
        ringSeconds: settings.mailbox.ringSeconds,
        greeting: settings.mailbox.greeting,
        deliverTo: settings.mailbox.deliverTo?.accountId ?? null,
      },
      hours: settings.hours,
      menu: settings.menu,
      blocked: settings.blocked,
      door: settings.door,
      recording: settings.recording,
      fax: { ...settings.fax, deliverTo: settings.fax.deliverTo?.accountId ?? null },
      sip,
    });
  });

  app.put("/line", (c) => saveLine(c, store, save));

  app.put("/ring", async (c) => {
    const parsed = ringSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    const known = new Set(c.get("loaded").company.employees.map((employee) => employee.id));
    if (!parsed.data.members.every((id) => known.has(id))) {
      return c.json({ error: "Unbekannte Person" }, 400);
    }
    const { members, mode, stepSeconds, forward } = parsed.data;
    const number = forward ? toE164(forward.number) : null;
    if (forward && !number) return c.json({ error: "Keine gültige Nummer" }, 400);
    const settings = await store.settings();
    return save(c, {
      ...settings,
      ring: [...new Set(members)],
      ringMode: mode,
      ringStepSeconds: stepSeconds,
      forward: forward && number ? { number, afterSeconds: forward.afterSeconds } : null,
    });
  });

  // Missed calls leave "Zurückrufen" on this board: a person's own or a shared mailbox's.
  app.put("/callbacks", async (c) => {
    const parsed = callbacksSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    if (parsed.data.board && !ownerOf(c.get("loaded"), parsed.data.board)) {
      return c.json({ error: "Unbekanntes Board" }, 400);
    }
    await store.saveSettings({ ...(await store.settings()), callbackBoard: parsed.data.board });
    return c.body(null, 204);
  });

  // Direct numbers: each another IP phone at the Fritzbox with its own people.
  app.put("/lines", async (c) => {
    const parsed = linesSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Angaben unvollständig" }, 400);
    const settings = await store.settings();
    const known = new Set(c.get("loaded").company.employees.map((employee) => employee.id));
    const names = [settings.line?.username, ...parsed.data.lines.map((line) => line.username)];
    if (new Set(names.filter(Boolean)).size !== names.filter(Boolean).length) {
      return c.json({ error: "Jeder Benutzername nur einmal" }, 400);
    }
    const extraLines = [];
    for (const line of parsed.data.lines) {
      if (!line.ring.every((id) => known.has(id)))
        return c.json({ error: "Unbekannte Person" }, 400);
      const before = settings.extraLines.find((other) => other.id === line.id);
      const password = line.password || before?.password;
      if (!password) return c.json({ error: `Kennwort für „${line.label}“ fehlt` }, 400);
      extraLines.push({ ...line, id: before?.id ?? newLineId(), password });
    }
    return save(c, { ...settings, extraLines });
  });

  // Desk phones at the box: each gets a password once; the box hands it to the phone with its
  // provisioning file.
  app.put("/desks", async (c) => {
    const parsed = desksSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "MAC-Adresse oder Nummer ungültig" }, 400);
    const { desks } = parsed.data;
    const known = new Set(c.get("loaded").company.employees.map((employee) => employee.id));
    if (desks.some((desk) => desk.member && !known.has(desk.member))) {
      return c.json({ error: "Unbekannte Person" }, 400);
    }
    const unique = (values: string[]) => new Set(values).size === values.length;
    if (!unique(desks.map((desk) => desk.extension)) || !unique(desks.map((desk) => desk.mac))) {
      return c.json({ error: "Jede Nummer und MAC-Adresse nur einmal" }, 400);
    }
    const settings = await store.settings();
    const deskPhones = desks.map((desk) => {
      const before = settings.deskPhones.find((other) => other.id === desk.id);
      return {
        ...desk,
        id: before?.id ?? newLineId(),
        password: before?.password ?? randomSecret(18),
      };
    });
    return save(c, { ...settings, deskPhones });
  });

  app.put("/menu", async (c) => {
    const parsed = menuInput.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültiges Menü" }, 400);
    const settings = await store.settings();
    const { greeting, options } = parsed.data;
    if (greeting && !settings.sounds.some((sound) => sound.id === greeting)) {
      return c.json({ error: "Unbekannte Ansage" }, 400);
    }
    if (parsed.data.enabled && !greeting)
      return c.json({ error: "Das Menü braucht eine Ansage" }, 400);
    if (new Set(options.map((option) => option.digit)).size !== options.length) {
      return c.json({ error: "Jede Taste nur einmal" }, 400);
    }
    const known = new Set(c.get("loaded").company.employees.map((employee) => employee.id));
    if (!options.every((option) => option.members.every((id) => known.has(id)))) {
      return c.json({ error: "Unbekannte Person" }, 400);
    }
    return save(c, { ...settings, menu: parsed.data });
  });

  app.put("/recording", async (c) => {
    const parsed = recordingInput.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    const settings = await store.settings();
    const { notice } = parsed.data;
    if (notice && !settings.sounds.some((sound) => sound.id === notice)) {
      return c.json({ error: "Unbekannte Ansage" }, 400);
    }
    return save(c, { ...settings, recording: parsed.data });
  });

  app.put("/fax", async (c) => {
    const parsed = faxInput.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    const settings = await store.settings();
    const lines = [settings.line?.username, ...settings.extraLines.map((line) => line.username)];
    if (parsed.data.enabled && !lines.includes(parsed.data.line)) {
      return c.json({ error: "Unbekannte Leitung" }, 400);
    }
    const owner = parsed.data.deliverTo ? ownerOf(c.get("loaded"), parsed.data.deliverTo) : null;
    if (parsed.data.deliverTo && !owner) return c.json({ error: "Unbekanntes Postfach" }, 400);
    return save(c, {
      ...settings,
      fax: {
        ...parsed.data,
        deliverTo: owner ? { accountId: owner.id, email: owner.email } : null,
      },
    });
  });

  app.put("/door", async (c) => {
    const parsed = doorInput.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Nummer oder Code ungültig" }, 400);
    const known = new Set(c.get("loaded").company.employees.map((employee) => employee.id));
    if (!parsed.data.members.every((id) => known.has(id))) {
      return c.json({ error: "Unbekannte Person" }, 400);
    }
    await store.saveSettings({ ...(await store.settings()), door: parsed.data });
    return c.body(null, 204);
  });

  app.put("/blocked", async (c) => {
    const parsed = blockedInput.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    const numbers = parsed.data.numbers.map((raw) => toE164(raw));
    if (numbers.some((number) => !number)) return c.json({ error: "Keine gültige Nummer" }, 400);
    const settings = await store.settings();
    const kept = settings.blocked.numbers;
    const me = c.get("loaded").selfId;
    return save(c, {
      ...settings,
      blocked: {
        anonymous: parsed.data.anonymous,
        numbers: [...new Set(numbers as string[])].map(
          (number) =>
            kept.find((entry) => entry.number === number) ?? {
              number,
              by: me,
              at: new Date().toISOString(),
            },
        ),
      },
    });
  });

  app.put("/mailbox", async (c) => {
    const parsed = mailboxSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    const settings = await store.settings();
    const { greeting, deliverTo } = parsed.data;
    if (greeting && !settings.sounds.some((sound) => sound.id === greeting)) {
      return c.json({ error: "Unbekannte Ansage" }, 400);
    }
    const owner = deliverTo ? ownerOf(c.get("loaded"), deliverTo) : null;
    if (deliverTo && !owner) return c.json({ error: "Unbekanntes Postfach" }, 400);
    return save(c, {
      ...settings,
      mailbox: {
        ...parsed.data,
        deliverTo: owner ? { accountId: owner.id, email: owner.email } : null,
      },
    });
  });

  app.put("/hours", async (c) => {
    const parsed = hoursInput.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültige Zeiten" }, 400);
    const settings = await store.settings();
    const { greeting, open, closedDays } = parsed.data;
    if (greeting && !settings.sounds.some((sound) => sound.id === greeting)) {
      return c.json({ error: "Unbekannte Ansage" }, 400);
    }
    if (open.some((range) => range.from >= range.to)) {
      return c.json({ error: "„Bis“ muss nach „von“ liegen" }, 400);
    }
    const days = [...new Map(closedDays.map((entry) => [entry.day, entry])).values()].sort(
      (left, right) => left.day.localeCompare(right.day),
    );
    return save(c, { ...settings, hours: { ...parsed.data, closedDays: days } });
  });

  // A new box: its pairing code is shown once and holds for half an hour.
  app.post("/boxes", async (c) => {
    const parsed = boxSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Name fehlt" }, 400);
    const { box, code } = await store.startPairing(parsed.data.name);
    return c.json({ box, code });
  });

  app.delete("/boxes/:id", async (c) => {
    const id = c.req.param("id");
    const box = (await store.boxes()).find((candidate) => candidate.id === id);
    c.set("about", { name: box?.name });
    await store.removeBox(id);
    return c.body(null, 204);
  });

  return app;
};
