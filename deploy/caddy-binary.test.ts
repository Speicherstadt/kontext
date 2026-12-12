// @vitest-environment node
/**
 * Die feste SHA-512 des Caddy-Binarys für deploy/caddy.test.ts: Für das Caddy aus
 * deploy/compose.yaml steht sie für jedes Ziel im Code, sonst nennt der Fehler, wo sie hingehört.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { caddyVersion, expectedSha512 } from "./caddy-binary";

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
});
