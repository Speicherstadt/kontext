// @vitest-environment node
/** Geheime Adressen in Caddys Log (deploy/Caddyfile mit dem echten Caddy), wenn ein Dienst fehlt. */
import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, get } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { removeTempDir } from "../dev/temp-dir";
import { ensureCaddy } from "./caddy-binary";

const root = mkdtempSync(join(tmpdir(), "caddy-log-"));
const freePort = (): Promise<number> => {
  const server = createServer();
  return new Promise((ok) =>
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => ok(port));
    }),
  );
};
const status = (port: number, path: string): Promise<number> =>
  new Promise((ok, fail) => {
    get({ port, host: "127.0.0.1", path, headers: { host: "kontext.firma.test" } }, (res) => {
      res.resume();
      res.on("end", () => ok(res.statusCode ?? 0));
    }).on("error", fail);
  });

let child: ChildProcess;
let port = 0;
let log = "";

beforeAll(async () => {
  const [http, https, down] = [await freePort(), await freePort(), await freePort()];
  port = http;
  // Kein Dienst läuft: so wie Stalwart bei einem Neustart oder Update.
  const text = readFileSync(join(import.meta.dirname, "Caddyfile"), "utf8")
    .replace(/ (kontext|stalwart|livekit|schreibzeug):\d+/g, ` 127.0.0.1:${down}`)
    .replace(
      /^\{\n/m,
      `{\n\tadmin off\n\thttp_port ${http}\n\thttps_port ${https}\n\tstorage file_system ${root}/data\n`,
    );
  const file = join(root, "Caddyfile");
  writeFileSync(file, text);
  child = spawn(ensureCaddy(), ["run", "--config", file, "--adapter", "caddyfile"], {
    env: {
      PATH: process.env.PATH,
      HOME: root,
      SITE_SCHEME: "http://",
      KONTEXT_DOMAIN: "kontext.firma.test",
      MAIL_DOMAIN: "firma.test",
      ACME_EMAIL: "kontext@localhost.invalid",
      SCHREIBZEUG_URL: "dokumente.firma.test",
    },
  });
  child.stderr?.on("data", (chunk) => {
    log += chunk;
  });
  await vi.waitUntil(() => status(port, "/").catch(() => 0), { timeout: 10_000 });
}, 120_000);

afterAll(() => {
  child.kill();
  removeTempDir(root);
});

it("attack: a calendar link's secret is not in Caddy's log while Stalwart is down (#871)", async () => {
  const secret = "pwzrojmbtmvsiejcc6a3zrpefj";
  expect(await status(port, `/calfeed/jwilc2t3k0ab-${secret}.ics`)).toBe(502);
  await expect.poll(() => log).toContain("/calfeed/");
  expect(log.split("\n").find((line) => line.includes("/calfeed/"))).not.toContain(secret);
});
