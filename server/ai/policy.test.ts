// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { AiConnection, ModelChoice } from "./connection";
import { type AiEnv, createAiPolicy } from "./policy";

const claude: AiConnection = { provider: "anthropic", url: "", apiKey: "of-the-company" };
const haiku: ModelChoice = { provider: "anthropic", url: "", model: "claude-haiku-5-5" };

const policyOf = (
  env: AiEnv,
  saved: {
    agents?: boolean;
    connection?: AiConnection | null;
    enabled?: boolean;
    model?: ModelChoice;
  } = {},
) =>
  createAiPolicy(env, {
    agentsEnabled: async () => saved.agents ?? true,
    aiConnection: async () => (saved.connection === undefined ? claude : saved.connection),
    assistantEnabled: async () => saved.enabled ?? null,
    assistantModel: async () => saved.model ?? null,
  });

describe("what is allowed of AI", () => {
  it("is the Firmenverwaltung's choice where the environment says nothing", async () => {
    expect(await policyOf({}).agents()).toEqual({ value: true, fixed: false });
    expect(await policyOf({}, { agents: false }).agents()).toEqual({ value: false, fixed: false });
    expect(await policyOf({}, { enabled: true, model: haiku }).activeAssistant()).toEqual({
      ...claude,
      model: "claude-haiku-5-5",
    });
    expect(await policyOf({}, { enabled: false, model: haiku }).activeAssistant()).toBeNull();
    expect(await policyOf({}, { enabled: true, connection: null }).activeAssistant()).toBeNull();
  });

  it("does not switch the assistant on just because there is an access", async () => {
    expect(await policyOf({}).activeAssistant()).toBeNull();
    // Set up before there was a switch: it has a model and stays.
    expect((await policyOf({}, { model: haiku }).activeAssistant())?.model).toBe(
      "claude-haiku-5-5",
    );
  });

  it("asks no model that was chosen for another access", async () => {
    const connection: AiConnection = { provider: "openai", url: "", apiKey: "sk-x" };
    const moved = policyOf({}, { connection, enabled: true, model: haiku });
    expect(await moved.assistant.model()).toEqual({ value: null, fixed: false });
    expect(await moved.activeAssistant()).toBeNull();
    // At Claude itself there is one to go on with.
    const other = { ...haiku, url: "https://ki.firma.test" };
    const back = policyOf({}, { enabled: true, model: other });
    expect((await back.activeAssistant())?.model).toBe("claude-sonnet-5-5");
  });

  it("is fixed by the environment, either way", async () => {
    const off = policyOf({ AGENTS_ENABLED: false, ASSISTANT_ENABLED: false }, { model: haiku });
    expect(await off.agents()).toEqual({ value: false, fixed: true });
    expect(await off.activeAssistant()).toBeNull();
    const on = policyOf(
      { AGENTS_ENABLED: true, ASSISTANT_ENABLED: true },
      { agents: false, enabled: false },
    );
    expect(await on.agents()).toEqual({ value: true, fixed: true });
    expect((await on.activeAssistant())?.model).toBe("claude-sonnet-5-5");
  });

  it("asks the environment's access instead of the company's, as a whole", async () => {
    const env: AiEnv = { AI_PROVIDER: "openai", AI_URL: "http://ollama:11434/v1" };
    const server = { provider: "openai", url: "http://ollama:11434/v1", apiKey: "" };
    expect(await policyOf(env).connection()).toEqual({ value: server, fixed: true });
    const withModel = { ...env, ASSISTANT_MODEL: "qwen3" };
    expect(await policyOf(withModel).activeAssistant()).toEqual({ ...server, model: "qwen3" });
    // The server gives the access, the company still decides whether to use it.
    expect(await policyOf(withModel, { enabled: false }).activeAssistant()).toBeNull();
  });
});
