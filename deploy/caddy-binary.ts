/**
 * Das Caddy-Binary in der Version aus deploy/compose.yaml für deploy/caddy.test.ts: einmal von den
 * Releases auf GitHub geladen, gegen deren SHA-512-Prüfsummen geprüft und unter .dev/bin/ behalten.
 * curl statt fetch, weil curl einen HTTPS-Proxy aus der Umgebung nimmt.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";

const repo = join(import.meta.dirname, "..");

/** "2.11.9" aus `image: docker.io/library/caddy:2.11.9-alpine`. */
export const caddyVersion = (compose: string): string => {
  const version = compose.match(/image: docker\.io\/library\/caddy:(\d+\.\d+\.\d+)-alpine/)?.[1];
  if (!version) throw new Error("Kein Caddy-Image in deploy/compose.yaml");
  return version;
};

const releaseTarget = (): string => {
  const os = { linux: "linux", darwin: "mac" }[process.platform as string];
  const arch = { x64: "amd64", arm64: "arm64" }[process.arch as string];
  if (!os || !arch) throw new Error(`Kein Caddy-Release für ${process.platform}/${process.arch}`);
  return `${os}_${arch}`;
};

const curl = (url: string, path: string) =>
  execFileSync("curl", ["-fsSL", "--proto", "=https", "--proto-redir", "=https", "-o", path, url]);

export const ensureCaddy = (): string => {
  const version = caddyVersion(readFileSync(join(repo, "deploy", "compose.yaml"), "utf8"));
  const binary = join(repo, ".dev", "bin", `caddy-${version}`);
  if (existsSync(binary)) return binary;

  mkdirSync(join(repo, ".dev", "bin"), { recursive: true });
  const dir = mkdtempSync(join(repo, ".dev", "caddy-"));
  try {
    const archive = `caddy_${version}_${releaseTarget()}.tar.gz`;
    const base = `https://github.com/caddyserver/caddy/releases/download/v${version}`;
    curl(`${base}/${archive}`, join(dir, archive));
    curl(`${base}/caddy_${version}_checksums.txt`, join(dir, "checksums.txt"));
    const expected = readFileSync(join(dir, "checksums.txt"), "utf8")
      .split("\n")
      .find((line) => line.endsWith(`  ${archive}`))
      ?.split(" ")[0];
    const actual = createHash("sha512")
      .update(readFileSync(join(dir, archive)))
      .digest("hex");
    if (!expected || expected !== actual) throw new Error(`Prüfsumme von ${archive} stimmt nicht`);
    execFileSync("tar", ["xzf", join(dir, archive), "-C", dir, "caddy"]);
    chmodSync(join(dir, "caddy"), 0o755);
    renameSync(join(dir, "caddy"), binary);
    return binary;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
