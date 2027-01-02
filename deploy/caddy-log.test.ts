// @vitest-environment node
/** Geheime Adressen stehen nicht in Caddys Log (deploy/Caddyfile, echter Caddy). */
import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, get } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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

/** Die Adresse, wie sie nach der Anfrage im Log steht; `start` ist ihr Anfang ohne Geheimnis. */
const logged = async (path: string, start: string): Promise<string> => {
  expect(await status(port, path)).toBe(502);
  const uri = () => /"uri":"([^"]*)"/.exec(log.slice(log.lastIndexOf(`"uri":"${start}`)))?.[1];
  await expect.poll(uri).toContain(start);
  return uri()!;
};

describe("Caddy's log", () => {
  const secret = "pwzrojmbtmvsiejcc6a3zrpefj";

  it.each([
    ["a calendar link (#871)", `/calfeed/jwilc2t3k0ab-${secret}.ics`, "/calfeed/[redacted]"],
    ["a meeting", `/meet/${secret}`, "/meet/[redacted]"],
    ["joining a meeting", `/api/meet/${secret}/join`, "/api/meet/[redacted]"],
    ["an answer to an invitation", `/rsvp?t=${secret}&r=accepted`, "/rsvp?t=[redacted]&r=accepted"],
    ["an answer with the token last", `/rsvp?r=no&t=${secret}`, "/rsvp?r=no&t=[redacted]"],
    ["joining a call", `/rtc/v1?x=1&access_token=${secret}`, "/rtc/v1?x=1&access_token=[redacted]"],
    ["the answer page's own request", `/api/rsvp?t=${secret}`, "/api/rsvp?t=[redacted]"],
  ])("names %s without its secret", async (_what, path, expected) => {
    expect(await logged(path, path.slice(0, path.indexOf(secret)).replace(/jwilc.*/, ""))).toBe(
      expected,
    );
  });

  it("keeps other addresses as they are", async () => {
    expect(await logged("/api/company/edition?x=1&start=2", "/api/company")).toBe(
      "/api/company/edition?x=1&start=2",
    );
  });
});
