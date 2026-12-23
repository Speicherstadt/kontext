import { describe, expect, it } from "vitest";
import {
  type AssistantView,
  hasChanged,
  initialForm,
  missing,
  picksModel,
  requestOf,
  withProvider,
} from "./assistant";

const none: AssistantView = {
  connection: null,
  connectionFixed: false,
  enabled: true,
  enabledFixed: false,
};
const claude: AssistantView = {
  ...none,
  connection: {
    provider: "anthropic",
    url: "",
    model: "claude-haiku-5-5",
    hasKey: true,
    keyEnd: "WXYZ",
  },
};

describe("the assistant's form", () => {
  it("starts with Claude and needs a key", () => {
    const form = initialForm(none);
    expect(form).toEqual({
      provider: "anthropic",
      url: "",
      model: "claude-sonnet-5-5",
      apiKey: "",
    });
    expect(missing(form, none)).toBe("key");
    expect(missing({ ...form, apiKey: "sk-ant-x" }, none)).toBeNull();
  });

  it("keeps the saved key only with its provider and address", () => {
    const form = initialForm(claude);
    expect(missing({ ...form, model: "claude-opus-5-5" }, claude)).toBeNull();
    expect(missing({ ...form, url: "https://ki.firma.test" }, claude)).toBe("key");
    expect(missing({ ...withProvider(form, "openai", claude), model: "gpt-5" }, claude)).toBe(
      "key",
    );
  });

  it("asks for no key at a server of one's own in OpenAI's format, but for the model", () => {
    const form = withProvider(initialForm(none), "openai", none);
    expect(missing({ ...form, url: "http://ollama:11434/v1" }, none)).toBe("model");
    expect(missing({ ...form, url: "http://ollama:11434/v1", model: "qwen3" }, none)).toBeNull();
  });

  it("offers Claude's list only at Anthropic itself, and the saved model with its provider", () => {
    const form = initialForm(claude);
    expect(picksModel(form)).toBe(true);
    expect(picksModel({ ...form, url: "https://ki.firma.test" })).toBe(false);
    const openai = withProvider(form, "openai", claude);
    expect(picksModel(openai)).toBe(false);
    expect(withProvider(openai, "anthropic", claude).model).toBe("claude-haiku-5-5");
  });

  it("sends a key only when one was typed in, and knows when nothing changed", () => {
    const form = initialForm(claude);
    expect(requestOf(form)).toEqual({ provider: "anthropic", url: "", model: "claude-haiku-5-5" });
    expect(hasChanged(form, claude)).toBe(false);
    expect(hasChanged({ ...form, apiKey: " neu " }, claude)).toBe(true);
    expect(requestOf({ ...form, apiKey: " neu " }).apiKey).toBe("neu");
  });
});
