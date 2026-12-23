// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { AssistantConnection } from "./connection";
import { type AiEnv, createAiPolicy } from "./policy";

const own: AssistantConnection = {
  provider: "anthropic",
  url: "",
  model: "claude-sonnet-5-5",
  apiKey: "of-the-company",
};

const policyOf = (
  env: AiEnv,
  saved: { agents?: boolean; assistant?: boolean; connection?: AssistantConnection | null } = {},
) =>
  createAiPolicy(env, {
    agentsEnabled: async () => saved.agents ?? true,
    assistantEnabled: async () => saved.assistant ?? true,
    assistant: async () => (saved.connection === undefined ? own : saved.connection),
  });

describe("what is allowed of AI", () => {
  it("is the Firmenverwaltung's choice where the environment says nothing", async () => {
    expect(await policyOf({}).agents()).toEqual({ value: true, fixed: false });
    expect(await policyOf({}, { agents: false }).agents()).toEqual({ value: false, fixed: false });
    expect(await policyOf({}).activeConnection()).toEqual(own);
    expect(await policyOf({}, { assistant: false }).activeConnection()).toBeNull();
    expect(await policyOf({}, { connection: null }).activeConnection()).toBeNull();
  });

  it("is fixed by the environment, either way", async () => {
    const off = policyOf({ AGENTS_ENABLED: false, ASSISTANT_ENABLED: false });
    expect(await off.agents()).toEqual({ value: false, fixed: true });
    expect(await off.activeConnection()).toBeNull();
    const on = policyOf(
      { AGENTS_ENABLED: true, ASSISTANT_ENABLED: true },
      { agents: false, assistant: false },
    );
    expect(await on.agents()).toEqual({ value: true, fixed: true });
    expect(await on.activeConnection()).toEqual(own);
  });

  it("asks the environment's API instead of the company's, as a whole", async () => {
    const env: AiEnv = {
      ASSISTANT_PROVIDER: "openai",
      ASSISTANT_URL: "http://ollama:11434/v1",
      ASSISTANT_MODEL: "qwen3",
    };
    const server = {
      provider: "openai",
      url: "http://ollama:11434/v1",
      model: "qwen3",
      apiKey: "",
    };
    expect(await policyOf(env).connection()).toEqual({ value: server, fixed: true });
    // The server gives the API, the company still decides whether to use it.
    expect(await policyOf(env, { assistant: false }).activeConnection()).toBeNull();
  });
});
