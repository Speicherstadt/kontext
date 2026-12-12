/**
 * Das Caddy-Binary in der Version aus deploy/compose.yaml für deploy/caddy.test.ts: einmal von den
 * Releases auf GitHub geladen, gegen die feste SHA-512 unten geprüft und unter .dev/bin/ behalten.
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
import { dirname, join } from "node:path";

const repo = join(import.meta.dirname, "..");

/** "2.11.9" aus `image: docker.io/library/caddy:2.11.9-alpine`. */
export const caddyVersion = (compose: string): string => {
  const version = compose.match(/image: docker\.io\/library\/caddy:(\d+\.\d+\.\d+)-alpine/)?.[1];
  if (!version) throw new Error("Kein Caddy-Image in deploy/compose.yaml");
  return version;
};

/**
 * SHA-512 der Release-Archive, fest im Code: Eine Prüfsumme aus demselben Release schützt nicht vor
 * einem manipulierten Release. Die Werte stammen aus caddy_<version>_checksums.txt, dessen Signatur
 * (.sig, Zertifikat .pem von Sigstore für .github/workflows/release.yml@refs/tags/v<version> in
 * caddyserver/caddy) geprüft wurde. Hebt Renovate das Caddy-Image, gehört die neue Version hierher
 * (docs/development.md, „New versions of Stalwart, LiveKit & co.“).
 */
const SHA512: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "2.11.9": {
    linux_amd64:
      "0e85544340290a16ce4bfb76fe7d65e9de1bf3a6e67f5ccfff30b30d27ea4c73e078077b7bf3e58ae60b6b12e44327705287059c775bca5782e8ee85ea7edd75",
    linux_arm64:
      "9e5e76d7888542924de2c25353ae87c5f77e2a22c5b1198633cae13688922282e05383d142599205c88d8d80eee5e967d291214d7abce4835329a191b20dd6e0",
    mac_amd64:
      "c36155058098d916a2f3049be3ade6ccb0a1cb0cf3cb50ee8806ea67d5249e567cf053024a5a4d2d50df5ec338c84c52aae1dfb147dfc62cabe1574a36d39282",
    mac_arm64:
      "166a8fdd183dc597ebe3a12d71e2e8eb313ab673ae8d3e286cb92bb0078d04233c23347543f7d7e8285b44136416e6718b0d106afe973de8ede4d81b6809c6bb",
  },
};

/** Die feste SHA-512 des Archivs; fehlt sie, sagt der Fehler, wo sie hingehört. */
export const expectedSha512 = (version: string, target: string): string => {
  const sha512 = SHA512[version]?.[target];
  if (!sha512) {
    throw new Error(
      `Keine feste SHA-512 für Caddy ${version} (${target}) in deploy/caddy-binary.ts: aus der geprüften caddy_${version}_checksums.txt eintragen (docs/development.md)`,
    );
  }
  return sha512;
};

const releaseTarget = (): string => {
  const os = { linux: "linux", darwin: "mac" }[process.platform as string];
  const arch = { x64: "amd64", arm64: "arm64" }[process.arch as string];
  if (!os || !arch) throw new Error(`Kein Caddy-Release für ${process.platform}/${process.arch}`);
  return `${os}_${arch}`;
};

type Download = (url: string, path: string) => void;

const curl: Download = (url, path) => {
  execFileSync("curl", ["-fsSL", "--proto", "=https", "--proto-redir", "=https", "-o", path, url]);
};

/**
 * Lädt das Release-Archiv, prüft es gegen die feste SHA-512 und legt erst danach das Binary unter
 * `binary` ab. `download` wird übergeben, damit der Test ein manipuliertes Archiv liefern kann.
 */
export const installCaddy = (
  version: string,
  binary: string,
  download: Download = curl,
): string => {
  mkdirSync(dirname(binary), { recursive: true });
  const dir = mkdtempSync(join(dirname(binary), "caddy-"));
  try {
    const target = releaseTarget();
    const expected = expectedSha512(version, target);
    const archive = `caddy_${version}_${target}.tar.gz`;
    download(
      `https://github.com/caddyserver/caddy/releases/download/v${version}/${archive}`,
      join(dir, archive),
    );
    const actual = createHash("sha512")
      .update(readFileSync(join(dir, archive)))
      .digest("hex");
    if (expected !== actual) throw new Error(`Prüfsumme von ${archive} stimmt nicht`);
    execFileSync("tar", ["xzf", join(dir, archive), "-C", dir, "caddy"]);
    chmodSync(join(dir, "caddy"), 0o755);
    renameSync(join(dir, "caddy"), binary);
    return binary;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

export const ensureCaddy = (): string => {
  const version = caddyVersion(readFileSync(join(repo, "deploy", "compose.yaml"), "utf8"));
  const binary = join(repo, ".dev", "bin", `caddy-${version}`);
  return existsSync(binary) ? binary : installCaddy(version, binary);
};
