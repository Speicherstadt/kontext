import { describe, expect, it } from "vitest";
import {
  type AiAccessView,
  canSave,
  initialForm,
  keepsKey,
  requestOf,
  withProvider,
} from "./ai-access";

const none: AiAccessView = { connection: null, fixed: false };
const claude: AiAccessView = {
  connection: { provider: "anthropic", url: "", hasKey: true, keyEnd: "WXYZ" },
  fixed: false,
};
const gateway = "https://ki.firma.test";

describe("the form for the access to a language model", () => {
  it("starts with Claude and needs a key", () => {
    const form = initialForm(none);
    expect(form).toEqual({ provider: "anthropic", url: "", apiKey: "" });
    expect(canSave(form, none)).toBe(false);
    expect(canSave({ ...form, apiKey: "sk-ant-x" }, none)).toBe(true);
  });

  it("keeps the saved key only with its provider and address", () => {
    const form = initialForm(claude);
    expect(keepsKey(form, claude)).toBe(true);
    expect(canSave(form, claude)).toBe(false);
    expect(keepsKey({ ...form, url: gateway }, claude)).toBe(false);
    expect(canSave({ ...form, url: gateway }, claude)).toBe(false);
    expect(keepsKey(withProvider(form, "openai", claude), claude)).toBe(false);
  });

  it("asks for no key at a server of one's own in OpenAI's format", () => {
    const form = withProvider(initialForm(none), "openai", none);
    expect(canSave(form, none)).toBe(false);
    expect(canSave({ ...form, url: "http://ollama:11434/v1" }, none)).toBe(true);
  });

  it("brings the saved address back with its provider, and takes it to no other", () => {
    const saved: AiAccessView = {
      ...claude,
      connection: { ...claude.connection!, url: gateway },
    };
    const other = withProvider(initialForm(saved), "openai", saved);
    expect(other.url).toBe("");
    expect(withProvider(other, "anthropic", saved).url).toBe(gateway);
  });

  it("sends a key only when one was typed in", () => {
    const form = initialForm(claude);
    expect(requestOf(form)).toEqual({ provider: "anthropic", url: "" });
    expect(requestOf({ ...form, apiKey: " neu " }).apiKey).toBe("neu");
  });
});
