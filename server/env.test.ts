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
      AI_PROVIDER: "",
      AI_URL: "",
      AI_API_KEY: "",
      ASSISTANT_ENABLED: "",
      ASSISTANT_MODEL: "",
      SPAM_AI_ENABLED: "",
      SPAM_AI_MODEL: "",
    });
    expect(env.AGENTS_ENABLED).toBeUndefined();
    expect(env.ASSISTANT_ENABLED).toBeUndefined();
    expect(env.SPAM_AI_ENABLED).toBeUndefined();
    expect(env.AI_PROVIDER).toBeUndefined();
    expect(readEnv({ BETTER_AUTH_SECRET: SECRET, AGENTS_ENABLED: "false" }).AGENTS_ENABLED).toBe(
      false,
    );
    expect(() => readEnv({ BETTER_AUTH_SECRET: SECRET, AGENTS_ENABLED: "vielleicht" })).toThrow(
      /AGENTS_ENABLED/,
    );
  });

  it("refuse half an access to a language model", () => {
    const read = (more: Record<string, string>) => readEnv({ BETTER_AUTH_SECRET: SECRET, ...more });
    expect(read({ AI_API_KEY: "sk-ant-x" }).AI_API_KEY).toBe("sk-ant-x");
    expect(() => read({ AI_PROVIDER: "openai" })).toThrow(/AI_API_KEY/);
    expect(() => read({ AI_URL: "https://ki.firma.test" })).toThrow(/AI_API_KEY/);
    expect(() => read({ ASSISTANT_MODEL: "claude-opus-5-5" })).toThrow(/AI_API_KEY/);
    expect(() => read({ SPAM_AI_MODEL: "claude-haiku-5-5" })).toThrow(/AI_API_KEY/);
    const ollama = { AI_PROVIDER: "openai", SPAM_AI_MODEL: "qwen3" };
    expect(read({ ...ollama, AI_URL: "http://ollama:11434/v1" }).SPAM_AI_MODEL).toBe("qwen3");
    expect(() => read({ ...ollama, AI_URL: "ftp://ollama/v1" })).toThrow(/AI_URL/);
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
