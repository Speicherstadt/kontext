/**
 * The telephone box's agent, next to Asterisk in the same container (host network).
 *
 *   KONTEXT_URL=https://kontext.firma.de PAIRING_CODE=K7QM-4XPA bun box/agent/main.ts
 *
 * Pairs once (or through the status page on :8089) and keeps the token in DATA_DIR, writes
 * Asterisk's configuration into ASTERISK_CONFIG_DIR whenever Kontext sends one, and talks to
 * Asterisk over AMI on localhost.
 */
import { lookup, resolveSrv } from "node:dns/promises";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { version as packageVersion } from "../../package.json";
import type { BoxConfig } from "../../server/model/phone-protocol";
import { createBoxFiles } from "./files";
import { createHandedOut } from "./handed-out";
import { type Credentials, pair } from "./link";
import { createAsterisk } from "./pbx";
import { type BoxState, runBox } from "./run";
import { macOfPath, snomSettings } from "./snom";
import { statusPage } from "./status-page";

// The release builds without build arguments (firsttris/workflows docker-release), so the version
// comes from package.json, which "Bump version" sets together with the tag; BOX_VERSION overrides it.
const VERSION = process.env.BOX_VERSION || packageVersion;
const DATA_DIR = process.env.DATA_DIR ?? "/data";
const CONFIG_DIR = process.env.ASTERISK_CONFIG_DIR ?? "/etc/asterisk";
const STATUS_PORT = Number(process.env.STATUS_PORT ?? 8089);
const AMI = {
  username: "kontext-agent",
  secret: process.env.AMI_SECRET ?? "",
  port: Number(process.env.AMI_PORT ?? 5038),
};
const PATHS = { sounds: join(DATA_DIR, "sounds"), recordings: join(DATA_DIR, "recordings") };
const credentialsFile = join(DATA_DIR, "kontext.json");
/** Where desk phones sign in (asterisk-config.ts). */
const SIP_PORT = 5070;
const configFile = join(DATA_DIR, "config.json");
const handedOutFile = join(DATA_DIR, "snom-handed-out.json");
const firstTime = createHandedOut({
  load: async () =>
    existsSync(handedOutFile)
      ? (JSON.parse(await readFile(handedOutFile, "utf8")) as string[])
      : [],
  save: async (keys) => {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(handedOutFile, JSON.stringify(keys), { mode: 0o600 });
  },
});

const loadCredentials = async (): Promise<Credentials | null> =>
  existsSync(credentialsFile)
    ? (JSON.parse(await readFile(credentialsFile, "utf8")) as Credentials)
    : null;

const saveCredentials = async (credentials: Credentials) => {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(credentialsFile, JSON.stringify(credentials), { mode: 0o600 });
};

// let: Zustand des Prozesses; aus der Datei gelesen oder später über /pair gesetzt.
let credentials = await loadCredentials();
// let: Zustand des Prozesses; den Stand der Box gibt es erst, wenn sie gekoppelt und gestartet ist.
let state: (() => BoxState) | null = null;
// let: Zustand des Prozesses; die Tischtelefone fragen die Einstellungen ab, sobald die Box läuft.
let currentConfig: (() => BoxConfig | null) | null = null;
// let: Zustand des Prozesses; der Fehler des letzten Kopplungsversuchs für die Statusseite.
let pairingError: string | undefined;

const start = async (paired: Credentials) => {
  const box = await runBox({
    credentials: paired,
    version: VERSION,
    makePbx: (events) =>
      createAsterisk({
        configDir: CONFIG_DIR,
        paths: PATHS,
        files: createBoxFiles({ credentials: paired, soundDir: PATHS.sounds }),
        ami: AMI,
        events,
        lookupIpv4: async (host) => (await lookup(host, { family: 4 })).address,
        resolveSipService: resolveSrv,
      }),
    lastConfig: existsSync(configFile)
      ? (JSON.parse(await readFile(configFile, "utf8")) as BoxConfig)
      : null,
    remember: (config) => writeFile(configFile, JSON.stringify(config), { mode: 0o600 }),
  });
  state = box.state;
  currentConfig = box.config;
};

const pairWith = async (url: string, code: string) => {
  credentials = await pair(url, code);
  await saveCredentials(credentials);
  await start(credentials);
};

if (!AMI.secret) throw new Error("AMI_SECRET fehlt");
if (credentials) await start(credentials);
else if (process.env.KONTEXT_URL && process.env.PAIRING_CODE) {
  await pairWith(process.env.KONTEXT_URL, process.env.PAIRING_CODE).catch((error: Error) => {
    pairingError = error.message;
  });
}

Bun.serve({
  port: STATUS_PORT,
  fetch: async (request) => {
    const url = new URL(request.url);
    // A Snom desk phone fetching its settings (only phones Kontext knows, by MAC).
    const mac = macOfPath(url.pathname);
    if (mac) {
      const desk = currentConfig?.()?.deskPhones.find((phone) => phone.mac === mac);
      if (!desk) return new Response("unbekannt", { status: 404 });
      const withPassword = await firstTime(mac, desk.password);
      return new Response(snomSettings(desk, url.hostname, SIP_PORT, withPassword), {
        headers: { "content-type": "application/xml; charset=utf-8" },
      });
    }
    if (request.method === "POST" && url.pathname === "/pair" && !credentials) {
      const form = await request.formData();
      pairingError = undefined;
      await pairWith(String(form.get("url") ?? ""), String(form.get("code") ?? "")).catch(
        (error: Error) => {
          pairingError = error.message;
        },
      );
      return Response.redirect("/", 303);
    }
    const html = statusPage({
      version: VERSION,
      paired: Boolean(credentials),
      kontextUrl: credentials?.url ?? null,
      state: state?.() ?? null,
      error: pairingError,
    });
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  },
});
console.log(`Kontext-Telefonbox ${VERSION}: Status auf http://0.0.0.0:${STATUS_PORT}`);
