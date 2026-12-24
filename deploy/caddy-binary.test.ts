// @vitest-environment node
/**
 * Die feste SHA-512 des Caddy-Binarys für deploy/caddy.test.ts: Für das Caddy aus
 * deploy/compose.yaml steht sie für jedes Ziel im Code, sonst nennt der Fehler, wo sie hingehört.
 * Ein Archiv mit anderem Inhalt wird nicht installiert.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { removeTempDir } from "../dev/temp-dir";
import { caddyVersion, expectedSha512, installCaddy } from "./caddy-binary";

const version = caddyVersion(readFileSync(join(import.meta.dirname, "compose.yaml"), "utf8"));

describe("feste SHA-512 von Caddy", () => {
  it.each(["linux_amd64", "linux_arm64", "mac_amd64", "mac_arm64"])(
    "steht für das Caddy aus compose.yaml (%s)",
    (target) => {
      expect(expectedSha512(version, target)).toMatch(/^[0-9a-f]{128}$/);
    },
  );

  it("fehlt sie, nennt der Fehler Version und Datei", () => {
    expect(() => expectedSha512("0.0.0", "linux_amd64")).toThrow(
      /Caddy 0\.0\.0 \(linux_amd64\) in deploy\/caddy-binary\.ts/,
    );
  });

  it("Angriff: ein Archiv, das nicht zur festen SHA-512 passt, wird nicht installiert", () => {
    const dir = mkdtempSync(join(tmpdir(), "caddy-binary-"));
    const binary = join(dir, "bin", `caddy-${version}`);
    const urls: string[] = [];
    // Ein gültiges Archiv mit einem fremden "caddy", wie es ein manipuliertes Release liefern würde.
    const forged = (url: string, path: string) => {
      urls.push(url);
      writeFileSync(join(dir, "caddy"), "#!/bin/sh\necho manipuliert\n");
      execFileSync("tar", ["czf", path, "-C", dir, "caddy"]);
    };
    try {
      expect(() => installCaddy(version, binary, forged)).toThrow(
        /Prüfsumme von caddy_.* stimmt nicht/,
      );
      expect(existsSync(binary)).toBe(false);
      expect(urls).toHaveLength(1);
      expect(urls[0]).toMatch(
        new RegExp(
          `^https://github\\.com/caddyserver/caddy/releases/download/v${version}/caddy_${version}_(linux|mac)_(amd64|arm64)\\.tar\\.gz$`,
        ),
      );
    } finally {
      removeTempDir(dir);
    }
  });
});
