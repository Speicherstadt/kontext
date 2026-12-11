// @vitest-environment node
/**
 * deploy/compose.yaml, wie Docker Compose es mit deploy/.env.example und den Profilen ausrollt:
 * Nur Caddy im Profil "https" belegt die Ports 80 und 443 auf dem Server, und der Verteiler im
 * Profil "proxy" gibt Caddy den Namen von Schreibzeug ohne Schema.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ensureCaddy } from "./caddy-binary";

type Port = { host_ip?: string; published?: string; target: number; protocol?: string };
type Service = { ports?: Port[]; command?: string[]; environment?: Record<string, string> };

const deploy = import.meta.dirname;

/**
 * Führt den Befehl des Verteilers mit seiner Umgebung aus; statt `caddy` läuft `stub` (ein
 * Shell-Skript). `config` schreibt "$" wieder als "$$", damit die Ausgabe eine Compose-Datei bleibt;
 * der Container bekommt "$".
 */
const runDistributorCommand = (stub: string) => {
  const { command = [], environment = {} } = services("proxy,documents")["caddy-http"] ?? {};
  const bin = mkdtempSync(join(tmpdir(), "caddy-command-"));
  try {
    writeFileSync(join(bin, "caddy"), `#!/bin/sh\n${stub}\n`);
    chmodSync(join(bin, "caddy"), 0o755);
    const [shell = "", ...args] = command.map((part) => part.replaceAll("$$", "$"));
    const result = spawnSync(shell === "/bin/sh" ? "sh" : shell, args, {
      encoding: "utf8",
      env: { PATH: `${bin}:${process.env.PATH}`, HOME: bin, ...environment },
    });
    return { ...result, environment };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
};

const services = (profiles: string): Record<string, Service> => {
  const json = execFileSync(
    "docker",
    ["compose", "--env-file", ".env.example", "-f", "compose.yaml", "config", "--format", "json"],
    { cwd: deploy, encoding: "utf8", env: { ...process.env, COMPOSE_PROFILES: profiles } },
  );
  return JSON.parse(json).services;
};

/** Welche Dienste die Ports 80 oder 443 des Servers veröffentlichen, als "dienst port/protokoll". */
const webPorts = (all: Record<string, Service>) =>
  Object.entries(all).flatMap(([name, service]) =>
    (service.ports ?? [])
      .filter((port) => ["80", "443"].includes(port.published ?? ""))
      .map((port) => `${name} ${port.published}/${port.protocol}`),
  );

describe("deploy/compose.yaml", () => {
  it("without https no container takes port 80 or 443 on the server", () => {
    const all = services("proxy,calls,documents");
    expect(webPorts(all)).toEqual([]);
    expect(Object.keys(all)).not.toContain("caddy");
    expect(all["caddy-http"]?.ports).toEqual([
      expect.objectContaining({ host_ip: "127.0.0.1", published: "8081", target: 80 }),
    ]);
  });

  it("with https only Caddy takes 80 and 443, as before", () => {
    const all = services("https,calls,documents");
    expect(webPorts(all).sort()).toEqual(["caddy 443/tcp", "caddy 443/udp", "caddy 80/tcp"]);
    expect(Object.keys(all)).not.toContain("caddy-http");
  });

  it("the distributor hands Caddy Schreibzeug's name without https://", () => {
    // Statt Caddy zeigt ein Platzhalter, womit der Befehl ihn startet.
    const { stdout, environment } = runDistributorCommand('echo "$SCHREIBZEUG_URL $*"');
    expect(stdout.trim()).toBe(
      "dokumente.weber-haustechnik.de run --config /etc/caddy/Caddyfile --adapter caddyfile",
    );
    expect(environment.SITE_SCHEME).toBe("http://");
  });

  it("the distributor's command and settings make a valid Caddyfile", () => {
    // Der echte Caddy liest deploy/Caddyfile mit genau der Umgebung, die der Befehl ihm gibt.
    const caddy = ensureCaddy();
    const { status, stderr } = runDistributorCommand(
      `exec "${caddy}" adapt --config "${join(deploy, "Caddyfile")}" --adapter caddyfile`,
    );
    expect(stderr).not.toContain("error");
    expect(status).toBe(0);
  });
});
