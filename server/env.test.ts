// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readEnv } from "./env";

const SECRET = "x".repeat(48);

describe("settings", () => {
  it("start with real secrets", () => {
    const env = readEnv({ BETTER_AUTH_SECRET: SECRET, LIVEKIT_API_SECRET: SECRET });
    expect(env.LIVEKIT_API_SECRET).toBe(SECRET);
  });

  it("refuse the placeholders from .env.example, long as they are", () => {
    const placeholder = "change-me-to-48-random-characters";
    expect(() => readEnv({ BETTER_AUTH_SECRET: placeholder })).toThrow(/Platzhalter/);
    expect(() => readEnv({ BETTER_AUTH_SECRET: SECRET, LIVEKIT_API_SECRET: placeholder })).toThrow(
      /LIVEKIT_API_SECRET/,
    );
    expect(() =>
      readEnv({ BETTER_AUTH_SECRET: SECRET, SCHREIBZEUG_CLIENT_SECRET: placeholder }),
    ).toThrow(/SCHREIBZEUG_CLIENT_SECRET/);
  });

  it("leave calls and documents off without their secrets", () => {
    const env = readEnv({ BETTER_AUTH_SECRET: SECRET, LIVEKIT_API_SECRET: "" });
    expect(env.LIVEKIT_API_SECRET).toBeUndefined();
  });

  it("ask Photon for places unless PLACES_URL is set empty", () => {
    expect(readEnv({ BETTER_AUTH_SECRET: SECRET }).PLACES_URL).toBe(
      "https://photon.komoot.io/api/",
    );
    expect(readEnv({ BETTER_AUTH_SECRET: SECRET, PLACES_URL: "" }).PLACES_URL).toBe("");
    expect(() => readEnv({ BETTER_AUTH_SECRET: SECRET, PLACES_URL: "photon" })).toThrow(
      /PLACES_URL/,
    );
  });

  it("nehmen Name und Farbe der App, leer wie nicht gesetzt, und melden eine unbekannte Farbe", () => {
    const appOf = (own: Record<string, string>) => {
      const env = readEnv({ BETTER_AUTH_SECRET: SECRET, ...own });
      return [env.KONTEXT_APP_NAME, env.KONTEXT_APP_COLOR];
    };
    expect(appOf({})).toEqual(["Kontext", "gray"]);
    expect(appOf({ KONTEXT_APP_NAME: "", KONTEXT_APP_COLOR: "" })).toEqual(["Kontext", "gray"]);
    expect(appOf({ KONTEXT_APP_NAME: " Büro ", KONTEXT_APP_COLOR: "teal" })).toEqual([
      "Büro",
      "teal",
    ]);
    expect(() => appOf({ KONTEXT_APP_COLOR: "lila" })).toThrow(/KONTEXT_APP_COLOR/);
    expect(() => appOf({ KONTEXT_APP_NAME: "x".repeat(41) })).toThrow(/KONTEXT_APP_NAME/);
  });

  it("checks TRUSTED_PROXIES as comma-separated IP addresses or CIDRs", () => {
    expect(readEnv({ BETTER_AUTH_SECRET: SECRET }).TRUSTED_PROXIES).toBeUndefined();
    expect(
      readEnv({ BETTER_AUTH_SECRET: SECRET, TRUSTED_PROXIES: "  " }).TRUSTED_PROXIES,
    ).toBeUndefined();
    expect(
      readEnv({ BETTER_AUTH_SECRET: SECRET, TRUSTED_PROXIES: "10.0.0.0/8, 172.18.0.2" })
        .TRUSTED_PROXIES,
    ).toEqual(["10.0.0.0/8", "172.18.0.2"]);
    expect(() => readEnv({ BETTER_AUTH_SECRET: SECRET, TRUSTED_PROXIES: "not-a-cidr" })).toThrow(
      /TRUSTED_PROXIES/,
    );
    expect(() => readEnv({ BETTER_AUTH_SECRET: SECRET, TRUSTED_PROXIES: " , , " })).toThrow(
      /TRUSTED_PROXIES/,
    );
  });
});
