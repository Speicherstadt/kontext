// @vitest-environment node
/**
 * deploy/Caddyfile mit dem echten Caddy aus deploy/compose.yaml, als HTTP-Verteiler hinter einem
 * vorgeschalteten Proxy (Profil "proxy"): welche Client-Adresse er den Diensten in
 * X-Forwarded-For weitergibt, mit und ohne KONTEXT_TRUSTED_PROXIES, und dass jeder Weg ankommt.
 * Die Dienste vertritt ein Echo-Server, der die empfangenen Header zurückgibt.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { removeTempDir } from "../dev/temp-dir";
import { ensureCaddy } from "./caddy-binary";

const UPSTREAMS = ["kontext:3000", "stalwart:8080", "livekit:7880", "schreibzeug:3000"] as const;
type Upstream = (typeof UPSTREAMS)[number];

type Echo = { upstream: Upstream; xff: string | null; proto: string | null; path: string };

const root = mkdtempSync(join(tmpdir(), "caddy-"));
const servers: Server[] = [];
const caddies: ChildProcess[] = [];
const ports = new Map<Upstream, number>();
let caddy = "";

/** Ein Dienst: antwortet mit dem, was Caddy ihm geschickt hat; /api/live hält den Strom offen. */
const startEcho = (upstream: Upstream): Promise<number> => {
  const server = createServer((req, res) => {
    const echo: Echo = {
      upstream,
      xff: req.headers["x-forwarded-for"]?.toString() ?? null,
      proto: req.headers["x-forwarded-proto"]?.toString() ?? null,
      path: req.url ?? "",
    };
    if (req.url === "/api/live") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify(echo)}\n\n`);
      setTimeout(() => res.end(), 3000);
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(echo));
  });
  servers.push(server);
  return new Promise((ok) =>
    server.listen(0, "127.0.0.1", () => ok((server.address() as AddressInfo).port)),
  );
};

const freePort = (): Promise<number> => {
  const server = createServer();
  return new Promise((ok) =>
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => ok(port));
    }),
  );
};

/** Das Caddyfile aus deploy/, nur mit den Echo-Servern statt der Dienste und eigenen Ports. */
const testCaddyfile = (httpPort: number, httpsPort: number): string => {
  let text = readFileSync(join(import.meta.dirname, "Caddyfile"), "utf8");
  for (const upstream of UPSTREAMS) {
    text = text.replaceAll(` ${upstream}`, ` 127.0.0.1:${ports.get(upstream)}`);
  }
  return text.replace(
    /^\{\n/m,
    `{\n\tadmin off\n\thttp_port ${httpPort}\n\thttps_port ${httpsPort}\n\tstorage file_system ${root}/data\n`,
  );
};

/** Caddy wie der Dienst caddy-http in deploy/compose.yaml (Profil "proxy"). */
const startDistributor = async (trustedProxies?: string): Promise<number> => {
  const [httpPort, httpsPort] = [await freePort(), await freePort()];
  const file = join(root, `Caddyfile-${httpPort}`);
  writeFileSync(file, testCaddyfile(httpPort, httpsPort));
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: root,
    SITE_SCHEME: "http://",
    KONTEXT_DOMAIN: "kontext.firma.test",
    MAIL_DOMAIN: "firma.test",
    ACME_EMAIL: "kontext@localhost.invalid",
    // so, wie es der Befehl von caddy-http aus https://dokumente.firma.test macht
    SCHREIBZEUG_URL: "dokumente.firma.test",
  };
  if (trustedProxies !== undefined) env.KONTEXT_TRUSTED_PROXIES = trustedProxies;
  const child = spawn(caddy, ["run", "--config", file, "--adapter", "caddyfile"], { env });
  caddies.push(child);
  let log = "";
  child.stderr?.on("data", (chunk) => {
    log += chunk;
  });
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Caddy beendet:\n${log}`);
    try {
      await send(httpPort, "kontext.firma.test", "/");
      return httpPort;
    } catch {
      await new Promise((ok) => setTimeout(ok, 50));
    }
  }
  throw new Error(`Caddy antwortet nicht:\n${log}`);
};

type Reply = { status: number; headers: Record<string, string | string[] | undefined> };

const send = (
  port: number,
  host: string,
  path: string,
  headers: Record<string, string> = {},
): Promise<Reply & { body: string }> =>
  new Promise((ok, fail) => {
    const req = request({ port, host: "127.0.0.1", path, headers: { host, ...headers } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => ok({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", fail);
    req.end();
  });

const echo = async (port: number, host: string, path: string, xff?: string): Promise<Echo> => {
  const reply = await send(port, host, path, xff ? { "x-forwarded-for": xff } : {});
  expect(reply.status).toBe(200);
  return JSON.parse(reply.body);
};

/** Die erste Nachricht von /api/live und wie lange sie gebraucht hat (der Strom bleibt 3 s offen). */
const firstLiveEvent = (port: number): Promise<{ ms: number; encoding?: string }> =>
  new Promise((ok, fail) => {
    const started = performance.now();
    const req = request(
      {
        port,
        host: "127.0.0.1",
        path: "/api/live",
        headers: { host: "kontext.firma.test", "accept-encoding": "gzip, zstd" },
      },
      (res) => {
        res.once("data", () => {
          ok({
            ms: performance.now() - started,
            encoding: res.headers["content-encoding"]?.toString(),
          });
          req.destroy();
        });
      },
    );
    req.on("error", fail);
    req.end();
  });

beforeAll(async () => {
  caddy = ensureCaddy();
  for (const upstream of UPSTREAMS) ports.set(upstream, await startEcho(upstream));
}, 120_000);

afterAll(() => {
  for (const child of caddies) child.kill();
  for (const server of servers) server.close();
  removeTempDir(root);
});

describe("Caddy as the HTTP distributor behind a reverse proxy", () => {
  it("without KONTEXT_TRUSTED_PROXIES passes on only the address it sees, as before", async () => {
    const port = await startDistributor();
    const reply = await echo(port, "kontext.firma.test", "/", "198.51.100.9");
    expect(reply.xff).toBe("127.0.0.1");
  });

  it("attack: a forged X-Forwarded-For from an address that is not the set proxy is dropped", async () => {
    const port = await startDistributor("192.0.2.10");
    const reply = await echo(port, "kontext.firma.test", "/", "198.51.100.9");
    expect(reply.xff).toBe("127.0.0.1");
  });

  it("through the set proxy, two clients arrive as two addresses", async () => {
    const port = await startDistributor("127.0.0.1/8");
    const first = await echo(port, "kontext.firma.test", "/", "203.0.113.1");
    const second = await echo(port, "kontext.firma.test", "/", "203.0.113.2");
    expect([first.xff, second.xff]).toEqual(["203.0.113.1", "203.0.113.2"]);
  });

  it("attack: an address the client put in front of X-Forwarded-For does not count", async () => {
    const port = await startDistributor("127.0.0.1/8");
    const reply = await echo(port, "kontext.firma.test", "/", "198.51.100.9, 203.0.113.5");
    expect(reply.xff).toBe("203.0.113.5");
  });

  it("takes several networks, separated by spaces", async () => {
    const port = await startDistributor("192.0.2.10 127.0.0.1/8");
    const reply = await echo(port, "kontext.firma.test", "/", "203.0.113.7");
    expect(reply.xff).toBe("203.0.113.7");
  });

  it("an empty KONTEXT_TRUSTED_PROXIES trusts nobody", async () => {
    const port = await startDistributor("");
    const reply = await echo(port, "kontext.firma.test", "/", "198.51.100.9");
    expect(reply.xff).toBe("127.0.0.1");
  });

  it("routes every way to its service with the client's address", async () => {
    const port = await startDistributor("127.0.0.1/8");
    const ways: [string, string, Upstream][] = [
      ["kontext.firma.test", "/", "kontext:3000"],
      ["kontext.firma.test", "/api/auth/get-session", "kontext:3000"],
      ["kontext.firma.test", "/dav/tasks", "kontext:3000"],
      ["kontext.firma.test", "/dav/cal/anna", "stalwart:8080"],
      ["kontext.firma.test", "/dav/card/anna", "stalwart:8080"],
      ["kontext.firma.test", "/.well-known/caldav", "stalwart:8080"],
      ["kontext.firma.test", "/mail/config-v1.1.xml", "stalwart:8080"],
      ["kontext.firma.test", "/calfeed/a1-b2.ics", "stalwart:8080"],
      ["kontext.firma.test", "/.well-known/oauth-protected-resource", "kontext:3000"],
      ["kontext.firma.test", "/EWS/Exchange.asmx", "stalwart:8080"],
      ["kontext.firma.test", "/Microsoft-Server-ActiveSync", "stalwart:8080"],
      ["kontext.firma.test", "/autodiscover/autodiscover.xml", "stalwart:8080"],
      ["kontext.firma.test", "/rtc/validate", "livekit:7880"],
      ["mta-sts.firma.test", "/.well-known/mta-sts.txt", "stalwart:8080"],
      ["openpgpkey.firma.test", "/.well-known/openpgpkey/firma.test/hu/abc", "kontext:3000"],
      ["dokumente.firma.test", "/", "schreibzeug:3000"],
    ];
    for (const [host, path, upstream] of ways) {
      const reply = await echo(port, host, path, "203.0.113.9");
      expect({ host, path, upstream: reply.upstream, xff: reply.xff }).toEqual({
        host,
        path,
        upstream,
        xff: "203.0.113.9",
      });
    }
  });

  it("passes only calendar links' files under /calfeed on to Stalwart (#871)", async () => {
    const port = await startDistributor();
    const upstreamOf = async (path: string) => {
      const { upstream, path: asked } = await echo(port, "kontext.firma.test", path);
      return { upstream, asked };
    };
    // Die Form der Adresse: <id>-<secret>.ics (link_url in crates/scheduling/src/registry.rs, 1.4.0).
    const feed = "/calfeed/jwilc2t3k0ab-pwzrojmbtmvsiejcc6a3zrpefj.ics";
    expect(await upstreamOf(feed)).toEqual({ upstream: "stalwart:8080", asked: feed });
    for (const path of ["/calfeed", "/calfeed/", "/calfeed/a/b.ics", "/calfeedx/a-b.ics"])
      expect(await upstreamOf(path)).toEqual({ upstream: "kontext:3000", asked: path });
  });

  it("asks Stalwart for exactly the file it checked", async () => {
    const port = await startDistributor();
    const reply = await echo(port, "kontext.firma.test", "//calfeed/a-b.ics");
    expect(reply).toMatchObject({ upstream: "stalwart:8080", path: "/calfeed/a-b.ics" });
    for (const path of ["/calfeed/../admin", "/calfeed/..%2fadmin"])
      expect((await echo(port, "kontext.firma.test", path)).upstream).toBe("kontext:3000");
  });

  it("keeps https as the scheme the set proxy reports", async () => {
    const port = await startDistributor("127.0.0.1/8");
    const reply = await send(port, "kontext.firma.test", "/", { "x-forwarded-proto": "https" });
    expect(JSON.parse(reply.body).proto).toBe("https");
  });

  it("passes the live stream on at once and uncompressed", async () => {
    const port = await startDistributor("127.0.0.1/8");
    const { ms, encoding } = await firstLiveEvent(port);
    expect(encoding).toBeUndefined();
    expect(ms).toBeLessThan(2000);
  });
});
