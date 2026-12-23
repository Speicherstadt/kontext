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

  it("leave AI to the Firmenverwaltung when nothing is set, as compose.yaml passes it", () => {
    const env = readEnv({
      BETTER_AUTH_SECRET: SECRET,
      AGENTS_ENABLED: "",
      ASSISTANT_ENABLED: "",
      ASSISTANT_PROVIDER: "",
      ASSISTANT_URL: "",
      ASSISTANT_MODEL: "",
      ASSISTANT_API_KEY: "",
    });
    expect(env.AGENTS_ENABLED).toBeUndefined();
    expect(env.ASSISTANT_ENABLED).toBeUndefined();
    expect(env.ASSISTANT_MODEL).toBeUndefined();
    expect(readEnv({ BETTER_AUTH_SECRET: SECRET, AGENTS_ENABLED: "false" }).AGENTS_ENABLED).toBe(
      false,
    );
    expect(() => readEnv({ BETTER_AUTH_SECRET: SECRET, AGENTS_ENABLED: "vielleicht" })).toThrow(
      /AGENTS_ENABLED/,
    );
  });

  it("refuse half a connection for the assistant", () => {
    const read = (more: Record<string, string>) => readEnv({ BETTER_AUTH_SECRET: SECRET, ...more });
    expect(() => read({ ASSISTANT_API_KEY: "sk-ant-x" })).toThrow(/ASSISTANT_MODEL/);
    expect(() => read({ ASSISTANT_MODEL: "claude-opus-5-5" })).toThrow(/ASSISTANT_API_KEY/);
    expect(() => read({ ASSISTANT_PROVIDER: "openai", ASSISTANT_MODEL: "gpt-5" })).toThrow(
      /ASSISTANT_API_KEY/,
    );
    const ollama = { ASSISTANT_PROVIDER: "openai", ASSISTANT_MODEL: "qwen3" };
    expect(read({ ...ollama, ASSISTANT_URL: "http://ollama:11434/v1" }).ASSISTANT_MODEL).toBe(
      "qwen3",
    );
    expect(() => read({ ...ollama, ASSISTANT_URL: "ftp://ollama/v1" })).toThrow(/ASSISTANT_URL/);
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
