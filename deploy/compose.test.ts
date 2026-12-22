// @vitest-environment node
/**
 * deploy/compose.yaml, wie Docker Compose es mit deploy/.env.example und den Profilen ausrollt:
 * Nur Caddy im Profil "https" belegt die Ports 80 und 443 auf dem Server, Einstellungen aus .env
 * kommen bei Caddy an, und der Befehl des Verteilers (Profil "proxy") startet Caddy mit einem
 * gültigen Caddyfile. Braucht die Docker CLI (`docker compose config`), keinen Daemon.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ensureCaddy } from "./caddy-binary";

type Port = { host_ip?: string; published?: string; target: number; protocol?: string };
type Service = {
  ports?: Port[];
  command?: string[];
  environment?: Record<string, string>;
  read_only?: boolean;
  cap_drop?: string[];
  cap_add?: string[];
  security_opt?: string[];
  user?: string;
  mem_limit?: string | number;
  memswap_limit?: string | number;
  tmpfs?: string[];
};

const deploy = import.meta.dirname;

/**
 * `docker compose config` mit deploy/.env.example ohne die Zeile `without`, dazu `extra`. Mit
 * `profiles` wie COMPOSE_PROFILES in der Umgebung, sonst gilt, was in der Datei steht.
 */
const services = (
  profiles: string | null,
  { without = "", extra = "" } = {},
): Record<string, Service> => {
  const dir = mkdtempSync(join(tmpdir(), "compose-env-"));
  try {
    const lines = readFileSync(join(deploy, ".env.example"), "utf8")
      .split("\n")
      .filter((line) => !without || !line.startsWith(`${without}=`));
    const envFile = join(dir, ".env");
    writeFileSync(envFile, `${lines.join("\n")}\n${extra}\n`);
    const { COMPOSE_PROFILES: _own, ...env } = process.env;
    const json = execFileSync(
      "docker",
      ["compose", "--env-file", envFile, "-f", "compose.yaml", "config", "--format", "json"],
      {
        cwd: deploy,
        encoding: "utf8",
        env: profiles === null ? env : { ...env, COMPOSE_PROFILES: profiles },
      },
    );
    return JSON.parse(json).services;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

/**
 * Führt den Befehl des Verteilers mit seiner Umgebung aus; statt `caddy` läuft `stub` (ein
 * Shell-Skript). `config` schreibt "$" wieder als "$$", damit die Ausgabe eine Compose-Datei bleibt;
 * der Container bekommt "$".
 */
const runDistributorCommand = (
  stub: string,
  service = services("proxy,documents")["caddy-http"],
) => {
  const { command = [], environment = {} } = service ?? {};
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

const adaptCaddyfile = () =>
  `exec "${ensureCaddy()}" adapt --config "${join(deploy, "Caddyfile")}" --adapter caddyfile`;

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

  it(".env.example as it is starts Caddy on 80 and 443", () => {
    // wie `cp deploy/.env.example deploy/.env`: der Standard der Standardinstallation
    const all = services(null);
    expect(webPorts(all).sort()).toEqual(["caddy 443/tcp", "caddy 443/udp", "caddy 80/tcp"]);
  });

  it("KONTEXT_TRUSTED_PROXIES from .env reaches only caddy-http, not caddy in profile https", () => {
    const extra = 'KONTEXT_TRUSTED_PROXIES="10.89.250.0/24 192.0.2.1"';
    const trusted = (profiles: string, service: string) =>
      services(profiles, { extra })[service]?.environment?.KONTEXT_TRUSTED_PROXIES;
    expect(trusted("proxy", "caddy-http")).toBe("10.89.250.0/24 192.0.2.1");
    expect(trusted("https", "caddy")).toBeUndefined();
  });

  it("KONTEXT_HTTP_PORT sets the distributor's port on 127.0.0.1", () => {
    const all = services("proxy", { extra: "KONTEXT_HTTP_PORT=9090" });
    expect(all["caddy-http"]?.ports).toEqual([
      expect.objectContaining({ host_ip: "127.0.0.1", published: "9090", target: 80 }),
    ]);
  });
});

describe("the distributor's command (caddy-http)", () => {
  it("hands Caddy Schreibzeug's name without https://", () => {
    // Statt Caddy zeigt ein Platzhalter, womit der Befehl ihn startet.
    const { stdout, environment } = runDistributorCommand('echo "$SCHREIBZEUG_URL $*"');
    expect(stdout.trim()).toBe(
      "dokumente.weber-haustechnik.de run --config /etc/caddy/Caddyfile --adapter caddyfile",
    );
    expect(environment.SITE_SCHEME).toBe("http://");
  });

  it("replaces the shell (exec), so the stop signal reaches Caddy", () => {
    const result = runDistributorCommand('echo "$$"');
    expect(result.stdout.trim()).toBe(String(result.pid));
  });

  it("makes a valid Caddyfile with its settings", () => {
    // Der echte Caddy liest deploy/Caddyfile mit genau der Umgebung, die der Befehl ihm gibt.
    const { status, stderr } = runDistributorCommand(adaptCaddyfile());
    expect(stderr).not.toContain("error");
    expect(status).toBe(0);
  });

  it("makes a valid Caddyfile without ACME_EMAIL in .env", () => {
    // Hinter Traefik holt Caddy keine Zertifikate; die Adresse fehlt dann oft in .env.
    const service = services("proxy", { without: "ACME_EMAIL" })["caddy-http"];
    const { status, stderr } = runDistributorCommand(adaptCaddyfile(), service);
    expect(stderr).not.toContain("error");
    expect(status).toBe(0);
  });
});

describe("deploy/Caddyfile of the standard installation (profile https, Quadlet)", () => {
  it("takes no HTTP/3 0-RTT and reads X-Forwarded-For strictly", () => {
    // Umgebung wie bei `caddy` in compose.yaml und in deploy/quadlet/caddy.container: kein SITE_SCHEME.
    const out = execFileSync(
      ensureCaddy(),
      ["adapt", "--config", join(deploy, "Caddyfile"), "--adapter", "caddyfile"],
      {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          HOME: tmpdir(),
          KONTEXT_DOMAIN: "kontext.firma.test",
          MAIL_DOMAIN: "firma.test",
          ACME_EMAIL: "admin@firma.test",
          SCHREIBZEUG_URL: "https://dokumente.firma.test",
        },
      },
    );
    const servers = Object.values(JSON.parse(out).apps.http.servers) as Record<string, unknown>[];
    expect(servers.map((server) => server.listen)).toEqual([[":443"]]);
    for (const server of servers) {
      expect(server.allow_0rtt).toBe(false);
      expect(server.trusted_proxies_strict).toBe(1);
      expect(server.trusted_proxies).toEqual({ source: "static" });
    }
  });
});

describe("hardening of the helper services", () => {
  // LiveKit SIP ist offen ins Internet, Caddy belegt die Ports 80/443: Keiner läuft mehr mit den
  // Standard-Capabilities, alle schreibgeschützt und mit Speichergrenze (ein Dienst soll auf einem
  // kleinen VPS nicht den Mailserver aushungern).
  const all = services("https,proxy,calls,documents");
  it.each(["caddy", "caddy-http", "livekit", "livekit-sip", "redis"])("%s is hardened", (name) => {
    const service = all[name];
    expect(service?.read_only).toBe(true);
    expect(service?.cap_drop).toEqual(["ALL"]);
    expect(service?.security_opt).toContain("no-new-privileges:true");
    expect(service?.mem_limit).toBeTruthy();
    // Wie --memory-swap in den Quadlets: kein Swap zusätzlich zur Grenze
    expect(service?.memswap_limit).toBe(service?.mem_limit);
  });
  it("caddy-http writes its state to memory, it has no volumes", () => {
    expect(all["caddy-http"]?.tmpfs).toEqual(expect.arrayContaining(["/tmp", "/data", "/config"]));
  });
  it("only Caddy keeps a capability, and only to bind ports 80/443", () => {
    for (const name of ["livekit", "livekit-sip", "redis"])
      expect(all[name]?.cap_add).toBeUndefined();
    expect(all.caddy?.cap_add).toEqual(["NET_BIND_SERVICE"]);
  });
  it("LiveKit, LiveKit SIP and Redis run without root", () => {
    expect(all.livekit?.user).toBe("65534:65534");
    expect(all["livekit-sip"]?.user).toBe("65534:65534");
    expect(all.redis?.user).toBe("999:1000");
  });
  it.each(["caddy", "livekit", "livekit-sip", "redis"])(
    "the Quadlet of %s is hardened the same way",
    (name) => {
      const unit = readFileSync(join(deploy, "quadlet", `${name}.container`), "utf8");
      expect(unit).toMatch(/^NoNewPrivileges=true$/m);
      expect(unit).toMatch(/^DropCapability=ALL$/m);
      expect(unit).toMatch(/^ReadOnly=true$/m);
      expect(unit).toMatch(/^PodmanArgs=--memory=(\d+m) --memory-swap=\1$/m);
    },
  );
  it("the Quadlets set the same users and Caddy's only capability as compose.yaml", () => {
    const unit = (name: string) =>
      readFileSync(join(deploy, "quadlet", `${name}.container`), "utf8");
    expect(unit("livekit")).toMatch(/^User=65534:65534$/m);
    expect(unit("livekit-sip")).toMatch(/^User=65534:65534$/m);
    expect(unit("redis")).toMatch(/^User=999:1000$/m);
    expect(unit("caddy")).toMatch(/^AddCapability=CAP_NET_BIND_SERVICE$/m);
    for (const name of ["livekit", "livekit-sip", "redis"])
      expect(unit(name)).not.toMatch(/^AddCapability=/m);
  });
});
