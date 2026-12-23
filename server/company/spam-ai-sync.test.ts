import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiConnection } from "../ai/connection";
import { type AiEnv, createAiPolicy } from "../ai/policy";
import type { Edition } from "./edition";
import type { Invocation } from "./management";
import { createSpamAi, MODEL_NAME, type RawModel, type RawSpamAi } from "./spam-ai";
import { createSpamAiSync, persistently } from "./spam-ai-sync";

const claude: AiConnection = { provider: "anthropic", url: "", apiKey: "sk-ant-of-the-company" };
const gateway: AiConnection = { provider: "openai", url: "https://ki.test/v1", apiKey: "sk-gw" };
const ON: RawSpamAi = { "@type": "Enable", mode: "Shadow", tiers: { "0": { modelId: "m1" } } };
const OFF: RawSpamAi = { "@type": "Disable" };

const claudeModel: RawModel = {
  id: "m1",
  "@type": "Anthropic",
  name: MODEL_NAME,
  model: "claude-sonnet-5-5",
  url: null,
  apiKey: { "@type": "Value" },
};
const geminiModel: RawModel = { ...claudeModel, "@type": "Gemini", model: "gemini-2.5-flash" };

/** Stalwart with this filter; `writes` says what one run changed there. */
const run = async ({
  env = {},
  access = claude,
  given = null,
  model = claudeModel,
  setting = ON,
  edition = "enterprise",
}: {
  env?: AiEnv;
  access?: AiConnection | null;
  given?: AiConnection | null;
  model?: RawModel | null;
  setting?: RawSpamAi;
  edition?: Edition;
}) => {
  const writes: Invocation[] = [];
  // let: was Stalwart zuletzt von Kontext bekam, wie in company_setting
  let kept = given;
  const store = {
    spamAiAccess: async () => kept,
    saveSpamAiAccess: async (next: AiConnection | null) => {
      kept = next;
    },
  };
  const request = async (calls: Invocation[]): Promise<Invocation[]> =>
    calls.map(([name, args, id]) => {
      if (name === "x:AiModel/get") return [name, { list: model ? [model] : [] }, id];
      if (name === "x:SpamAi/get") return [name, { list: [setting] }, id];
      writes.push([name, args, id]);
      return [name, args.create ? { created: { m: { id: "m9" } } } : {}, id];
    });
  const ai = createAiPolicy(env, {
    agentsEnabled: async () => true,
    aiConnection: async () => access,
    assistantEnabled: async () => null,
    assistantModel: async () => null,
  });
  const spamAi = createSpamAi(request, store);
  await createSpamAiSync({ spamAi, ai, settings: store, edition: async () => edition })();
  const written = writes.find(([name]) => name === "x:AiModel/set")?.[1];
  const filter = writes.find(([name]) => name === "x:SpamAi/set")?.[1].update as
    | { singleton: Record<string, unknown> }
    | undefined;
  return {
    writes: writes.map(([name]) => name),
    model: Object.values((written?.update ?? written?.create ?? {}) as Record<string, unknown>)[0],
    destroyed: written?.destroy,
    filter: filter?.singleton,
    kept,
  };
};

describe("the KI-Spamfilter follows the company's access", () => {
  it("leaves alone what is right, or the filter's own", async () => {
    expect((await run({ given: claude })).writes).toEqual([]);
    expect((await run({ model: geminiModel })).writes).toEqual([]);
    // Set by an admin in Stalwart since.
    const external = { ...ON, tiers: { "0": { modelId: "other" } } };
    expect((await run({ given: claude, setting: external })).writes).toEqual([]);
  });

  it("gets a new key, with model and effect as they were", async () => {
    const result = await run({ given: { ...claude, apiKey: "sk-ant-old" } });
    expect(result.model).toMatchObject({
      model: "claude-sonnet-5-5",
      apiKey: { secret: claude.apiKey },
    });
    expect(result.filter).toMatchObject({ "@type": "Enable", mode: "Shadow" });
    expect(result.kept).toEqual(claude);
  });

  it("goes off, and its copy of the key too, when the access is gone or needs a model", async () => {
    for (const access of [null, gateway]) {
      const result = await run({ access, given: claude });
      expect(result.filter).toEqual({ "@type": "Disable" });
      expect(result.destroyed).toEqual(["m1"]);
      expect(result.kept).toBeNull();
    }
    const off = await run({ access: null, given: claude, setting: OFF });
    expect(off.destroyed).toEqual(["m1"]);
  });
});

describe("the KI-Spamfilter follows the server's environment", () => {
  const env: AiEnv = { AI_PROVIDER: "openai", AI_URL: gateway.url, AI_API_KEY: gateway.apiKey };

  it("goes off when the environment says so, whoever it asked", async () => {
    const result = await run({ env: { SPAM_AI_ENABLED: false }, model: geminiModel });
    expect(result.filter).toEqual({ "@type": "Disable" });
    expect(result.destroyed).toBeUndefined();
    const already = await run({ env: { SPAM_AI_ENABLED: false }, setting: OFF });
    expect(already.writes).toEqual([]);
  });

  it("asks no other provider than the environment's", async () => {
    expect((await run({ env, model: geminiModel })).filter).toEqual({ "@type": "Disable" });
    const moved = await run({ env: { ...env, SPAM_AI_MODEL: "small" }, model: geminiModel });
    expect(moved.model).toMatchObject({ "@type": "OpenAi", url: gateway.url, model: "small" });
    expect(moved.kept).toEqual(gateway);
    expect((await run({ env, setting: OFF })).writes).toEqual([]);
  });

  it("goes on when the environment says so", async () => {
    const all = { ...env, SPAM_AI_ENABLED: true, SPAM_AI_MODEL: "small" };
    const result = await run({ env: all, model: null, setting: OFF });
    expect(result.filter).toMatchObject({ "@type": "Enable", tiers: { "0": { modelId: "m9" } } });
  });

  it("needs Stalwart Enterprise", async () => {
    const off = { SPAM_AI_ENABLED: false };
    expect((await run({ env: off, edition: "community" })).writes).toEqual([]);
    await expect(run({ env: off, edition: "unknown" })).rejects.toThrow();
  });
});

describe("persistently", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("answers after the first try and goes on until Stalwart is there", async () => {
    vi.useFakeTimers();
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sync = vi.fn(async () => {});
    sync.mockRejectedValueOnce(new Error("weg")).mockRejectedValueOnce(new Error("weg"));
    await persistently(sync, 1000)();
    expect(sync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sync).toHaveBeenCalledTimes(3);
    expect(warned).toHaveBeenCalledTimes(2);
  });
});
