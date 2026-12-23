import { describe, expect, it } from "vitest";
import { initialForm, missing, requestOf, type SpamAiView } from "./spam-ai";

const off: SpamAiView = {
  known: true,
  enabled: false,
  provider: null,
  model: "",
  url: "",
  hasKey: false,
  mode: "automatic",
  external: false,
  company: { recipient: null, model: "", only: false, enabledFixed: null, modelFixed: null },
};

const access = { ...off.company, recipient: "Claude (Anthropic)", model: "claude-haiku-5-5" };

const saved: SpamAiView = {
  ...off,
  enabled: true,
  provider: "anthropic",
  model: "claude-haiku-5-5",
  hasKey: true,
};

describe("the KI-Spamfilter form", () => {
  it("starts with Anthropic and a small model when nothing is set up", () => {
    expect(initialForm(off)).toMatchObject({
      enabled: false,
      provider: "anthropic",
      model: "claude-haiku-5-5",
    });
  });

  it("needs a key, unless one is saved for the same provider or the company's access is used", () => {
    const form = { ...initialForm(off), enabled: true };
    expect(missing(form, off)).toBe("key");
    expect(missing({ ...form, apiKey: "sk-ant-x" }, off)).toBeNull();
    expect(missing({ ...initialForm(saved) }, saved)).toBeNull();
    expect(missing({ ...initialForm(saved), provider: "openai", model: "gpt" }, saved)).toBe("key");
    const withAccess = { ...off, company: access };
    expect(missing({ ...form, provider: "company" }, withAccess)).toBeNull();
    expect(missing({ ...form, provider: "company" }, off)).toBe("access");
  });

  it("needs the server's address for Ollama, and a model", () => {
    const form = {
      ...initialForm(off),
      enabled: true,
      provider: "ollama" as const,
      model: "llama",
    };
    expect(missing(form, off)).toBe("url");
    expect(missing({ ...form, url: "http://ai:11434" }, off)).toBeNull();
    expect(missing({ ...form, model: " " }, off)).toBe("model");
  });

  it("sends only what applies", () => {
    expect(requestOf(initialForm(off))).toEqual({ enabled: false });
    expect(requestOf({ ...initialForm(saved), mode: "shadow" })).toEqual({
      enabled: true,
      provider: "anthropic",
      model: "claude-haiku-5-5",
      url: "",
      mode: "shadow",
    });
    expect(
      requestOf({
        ...initialForm(off),
        enabled: true,
        provider: "ollama",
        apiKey: "x",
        url: " http://ai ",
      }),
    ).toEqual({
      enabled: true,
      provider: "ollama",
      model: "claude-haiku-5-5",
      url: "http://ai",
      mode: "automatic",
    });
  });

  it("starts with the company's access where there is one, and stays with what is set up", () => {
    const form = initialForm({ ...off, company: access });
    expect(form).toMatchObject({ provider: "company", model: "claude-haiku-5-5" });
    expect(requestOf({ ...form, enabled: true, apiKey: "sk-left-over" })).not.toHaveProperty(
      "apiKey",
    );
    expect(initialForm({ ...saved, company: access }).provider).toBe("anthropic");
  });

  it("shows what the server's environment sets, whatever was set up before", () => {
    const fixed = { ...access, only: true, enabledFixed: true, modelFixed: "small" };
    expect(initialForm({ ...saved, enabled: false, company: fixed })).toMatchObject({
      enabled: true,
      provider: "company",
      model: "small",
    });
  });
});
