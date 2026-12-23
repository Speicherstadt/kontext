import { describe, expect, it } from "vitest";
import type { AiConnection } from "../ai/connection";
import { type AiEnv, createAiPolicy } from "../ai/policy";
import type { Invocation } from "./management";
import {
  asksAccess,
  createSpamAi,
  MODEL_NAME,
  modelObject,
  type RawModel,
  type RawSpamAi,
  type SpamAiSettings,
  spamAiObject,
  spamAiRoutes,
  toView,
} from "./spam-ai";

const anthropic: SpamAiSettings = {
  enabled: true,
  provider: "anthropic",
  model: "claude-haiku-5-5",
  mode: "automatic",
};

const claude: AiConnection = { provider: "anthropic", url: "", apiKey: "sk-ant-of-the-company" };

// As x:AiModel/get answers: the key masked (SecretKeyValue::into_value_with, structs_impl.rs).
const ownModel: RawModel = {
  id: "m1",
  "@type": "Anthropic",
  name: MODEL_NAME,
  model: "claude-haiku-5-5",
  url: null,
  apiKey: { "@type": "Value" },
};

describe("toView", () => {
  it("shows Kontext's model, whether a key is saved and the mode", () => {
    const spamAi: RawSpamAi = {
      "@type": "Enable",
      mode: "Shadow",
      tiers: { "0": { modelId: "m1" } },
    };
    expect(toView([ownModel], spamAi, null)).toEqual({
      known: true,
      enabled: true,
      provider: "anthropic",
      model: "claude-haiku-5-5",
      url: "",
      hasKey: true,
      mode: "shadow",
      external: false,
    });
  });

  it("says when it asks the company's access, and not that a key of its own is saved", () => {
    expect(toView([ownModel], undefined, claude)).toMatchObject({
      provider: "company",
      hasKey: false,
    });
    // Changed in Stalwart since: no longer the company's.
    const moved = { ...ownModel, url: "https://elsewhere.test" };
    expect(toView([moved], undefined, claude).provider).toBe("anthropic");
  });

  it("marks a filter switched on with a model made outside Kontext", () => {
    const other: RawModel = { id: "x", "@type": "OpenAi", name: "Admin's", model: "gpt" };
    const view = toView([other], { "@type": "Enable", tiers: { "0": { modelId: "x" } } }, null);
    expect(view).toMatchObject({ enabled: true, external: true, provider: null, hasKey: false });
  });

  it("is off without settings", () => {
    expect(toView([], { "@type": "Disable" }, null)).toMatchObject({
      enabled: false,
      external: false,
      mode: "automatic",
    });
  });
});

describe("the model for Stalwart", () => {
  const none = { access: null, given: null };
  const refused = { ok: false, error: "API-Schlüssel fehlt." };

  it("writes the provider's type, the key only when given", () => {
    const ollama = { ...anthropic, provider: "ollama" as const, url: "http://ai:11434" };
    expect(modelObject(ollama, undefined, none)).toEqual({
      ok: true,
      value: {
        "@type": "Ollama",
        name: MODEL_NAME,
        model: "claude-haiku-5-5",
        url: "http://ai:11434",
      },
    });
    expect(modelObject({ ...anthropic, apiKey: "sk-ant-x" }, ownModel, none)).toEqual({
      ok: true,
      value: {
        "@type": "Anthropic",
        name: MODEL_NAME,
        model: "claude-haiku-5-5",
        url: null,
        apiKey: { "@type": "Value", secret: "sk-ant-x" },
      },
    });
  });

  it("keeps the saved key for the same provider, not for another", () => {
    expect(modelObject(anthropic, ownModel, none).ok).toBe(true);
    expect(modelObject({ ...anthropic, provider: "gemini" }, ownModel, none)).toEqual(refused);
    expect(modelObject(anthropic, undefined, none)).toEqual(refused);
  });

  it("Angriff: der Schlüssel der Firma bleibt nicht bei einem eigenen Anbieter", () => {
    const gateway: AiConnection = { provider: "openai", url: "https://ki.test/v1", apiKey: "k" };
    const own = { ...ownModel, "@type": "OpenAi", url: gateway.url };
    const openai = { ...anthropic, provider: "openai" as const, model: "gpt-5-mini" };
    expect(modelObject(openai, own, { access: gateway, given: gateway })).toEqual(refused);
    expect(modelObject(anthropic, ownModel, { access: claude, given: claude })).toEqual(refused);
  });

  it("asks the company's access as the assistant does", () => {
    const input = { ...anthropic, provider: "company" as const, model: "m" };
    const written = (access: AiConnection | null) =>
      modelObject(input, undefined, { access, given: null });
    expect(written(null).ok).toBe(false);
    expect(written(claude)).toMatchObject({
      value: { "@type": "Anthropic", url: null, apiKey: { secret: claude.apiKey } },
    });
    // Stalwart adds "/messages" to an address with a path, "/v1/messages" only to a bare one.
    const gateway = { ...claude, url: "https://ki.test/claude/" };
    expect(written(gateway)).toMatchObject({ value: { url: "https://ki.test/claude/v1" } });
    const local: AiConnection = { provider: "openai", url: "http://ollama:11434/v1", apiKey: "" };
    expect(written(local)).toMatchObject({
      value: {
        "@type": "OpenAi",
        profile: "Generic",
        url: "http://ollama:11434/v1",
        apiKey: { "@type": "None" },
      },
    });
    const value = written(gateway);
    expect(value.ok && asksAccess({ id: "m1", ...value.value } as RawModel, gateway)).toBe(true);
  });
});

describe("the objects for Stalwart", () => {
  it("switches SpamAi on with the model as the only tier and the header, or off", () => {
    expect(spamAiObject({ ...anthropic, mode: "shadow" }, "m1")).toEqual({
      "@type": "Enable",
      mode: "Shadow",
      tiers: { "0": { modelId: "m1" } },
      addHeader: true,
    });
    expect(spamAiObject({ enabled: false })).toEqual({ "@type": "Disable" });
  });
});

/** A Stalwart that answers the calls in order and keeps them. */
const fakeStalwart = (models: RawModel[] = [], fail?: string) => {
  const calls: Invocation[] = [];
  const store = { given: null as AiConnection | null };
  const request = async (methodCalls: Invocation[]): Promise<Invocation[]> => {
    calls.push(...methodCalls);
    return methodCalls.map(([name, args, id]) => {
      if (name === "x:AiModel/get") return [name, { list: models }, id];
      if (name === "x:SpamAi/get") return [name, { list: [{ "@type": "Disable" }] }, id];
      if (name === "x:Action/set" && fail)
        return [name, { notCreated: { r: { type: "invalidProperties", description: fail } } }, id];
      if (name === "x:AiModel/set" && args.create)
        return [name, { created: { m: { id: "m9" } } }, id];
      return [name, {}, id];
    });
  };
  const spamAi = createSpamAi(request, {
    spamAiAccess: async () => store.given,
    saveSpamAiAccess: async (given) => {
      store.given = given;
    },
  });
  return { calls, store, spamAi };
};

const names = (calls: Invocation[]) => calls.map(([name]) => name);

describe("createSpamAi", () => {
  it("creates the model, points SpamAi at it and reloads", async () => {
    const stalwart = fakeStalwart();
    expect(await stalwart.spamAi.save({ ...anthropic, apiKey: "sk-ant-key" }, null)).toEqual({
      ok: true,
      value: null,
    });
    expect(names(stalwart.calls)).toEqual([
      "x:AiModel/get",
      "x:SpamAi/get",
      "x:AiModel/set",
      "x:SpamAi/set",
      "x:Action/set",
    ]);
    expect(stalwart.calls[3]![1]).toMatchObject({
      update: { singleton: { tiers: { "0": { modelId: "m9" } } } },
    });
  });

  it("updates its own model in place, keeping the key", async () => {
    const stalwart = fakeStalwart([ownModel]);
    await stalwart.spamAi.save({ ...anthropic, model: "claude-sonnet-5-5" }, null);
    const update = stalwart.calls[2]![1].update as Record<string, Record<string, unknown>>;
    expect(update.m1).toMatchObject({ model: "claude-sonnet-5-5" });
    expect(update.m1).not.toHaveProperty("apiKey");
  });

  it("refuses a new provider without a key, before writing anything", async () => {
    const stalwart = fakeStalwart([ownModel]);
    expect(await stalwart.spamAi.save({ ...anthropic, provider: "openai" }, null)).toEqual({
      ok: false,
      error: "API-Schlüssel fehlt.",
    });
    expect(names(stalwart.calls)).not.toContain("x:AiModel/set");
  });

  it("passes on Stalwart's refusal when it reloads", async () => {
    const stalwart = fakeStalwart([], "Invalid AI model URL");
    expect(await stalwart.spamAi.save({ ...anthropic, apiKey: "sk-ant-key" }, null)).toEqual({
      ok: false,
      error: "Invalid AI model URL",
    });
  });

  it("switching off writes Disable and reloads, the model stays", async () => {
    const stalwart = fakeStalwart([ownModel]);
    await stalwart.spamAi.save({ enabled: false }, null);
    expect(names(stalwart.calls)).toEqual(["x:SpamAi/set", "x:Action/set"]);
  });

  it("removing switches off, then deletes its model", async () => {
    const stalwart = fakeStalwart([ownModel]);
    await stalwart.spamAi.remove();
    expect(stalwart.calls.at(-1)).toEqual(["x:AiModel/set", { destroy: ["m1"] }, "0"]);
  });

  it("reads as unknown when the key lacks the rights", async () => {
    const store = { spamAiAccess: async () => null, saveSpamAiAccess: async () => {} };
    const spamAi = createSpamAi(async () => {
      throw new Error("forbidden");
    }, store);
    expect((await spamAi.read()).known).toBe(false);
  });
});

describe("spamAiRoutes", () => {
  const setup = (
    edition: "community" | "enterprise",
    models: RawModel[] = [],
    { env = {}, access = claude }: { env?: AiEnv; access?: AiConnection | null } = {},
  ) => {
    const stalwart = fakeStalwart(models);
    const ai = createAiPolicy(env, {
      agentsEnabled: async () => true,
      aiConnection: async () => access,
      assistantEnabled: async () => null,
      assistantModel: async () => null,
    });
    const app = spamAiRoutes(stalwart.spamAi, { ai, edition: async () => edition });
    const send = (method: string, body?: unknown) =>
      app.request("/", {
        method,
        headers: { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    return { stalwart, send };
  };

  it("shows the settings and the company's access", async () => {
    const view = await (await setup("enterprise", [ownModel]).send("GET")).json();
    expect(view).toMatchObject({
      known: true,
      provider: "anthropic",
      company: {
        recipient: "Claude (Anthropic)",
        model: "claude-haiku-5-5",
        only: false,
        enabledFixed: null,
        modelFixed: null,
      },
    });
    const none = await (await setup("enterprise", [], { access: null }).send("GET")).json();
    expect(none.company).toMatchObject({ recipient: null, model: "" });
  });

  it("allows only the access the environment sets, with its model", async () => {
    const env: AiEnv = { AI_API_KEY: "sk-ant-of-the-server", SPAM_AI_MODEL: "claude-haiku-5-5" };
    const { stalwart, send } = setup("enterprise", [ownModel], { env });
    const company = { ...anthropic, provider: "company" };
    expect((await send("PUT", { ...anthropic, apiKey: "sk-ant-own-key" })).status).toBe(403);
    expect((await send("PUT", { ...company, model: "claude-opus-5-5" })).status).toBe(403);
    expect(names(stalwart.calls)).not.toContain("x:AiModel/set");
    expect((await send("PUT", company)).status).toBe(200);
    expect(stalwart.store.given?.apiKey).toBe("sk-ant-of-the-server");
  });

  it("stays off or on where the environment says so", async () => {
    const off = setup("enterprise", [ownModel], { env: { SPAM_AI_ENABLED: false } });
    expect((await off.send("PUT", anthropic)).status).toBe(403);
    const on = setup("enterprise", [ownModel], { env: { SPAM_AI_ENABLED: true } });
    expect((await on.send("PUT", { enabled: false })).status).toBe(403);
    expect((await on.send("DELETE")).status).toBe(403);
    expect((await on.send("PUT", anthropic)).status).toBe(200);
  });

  it("refuses changes without Enterprise and writes nothing", async () => {
    const { stalwart, send } = setup("community");
    const response = await send("PUT", { ...anthropic, apiKey: "sk-ant-key" });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "Der KI-Spamfilter braucht Stalwart Enterprise.",
    });
    expect((await send("DELETE")).status).toBe(403);
    expect(names(stalwart.calls)).toEqual([]);
  });

  it("writes the company's access into Stalwart and remembers which", async () => {
    const { stalwart, send } = setup("enterprise");
    const response = await send("PUT", { ...anthropic, provider: "company" });
    expect(response.status).toBe(200);
    const create = stalwart.calls.find(([name]) => name === "x:AiModel/set")![1].create as Record<
      string,
      Record<string, unknown>
    >;
    expect(create.m!.apiKey).toEqual({ "@type": "Value", secret: claude.apiKey });
    expect(stalwart.store.given).toEqual(claude);
    // A provider of its own again: Kontext keeps nothing in line any more.
    await send("PUT", { ...anthropic, apiKey: "sk-ant-own-key" });
    expect(stalwart.store.given).toBeNull();
  });

  it("refuses an incomplete form", async () => {
    const response = await setup("enterprise").send("PUT", {
      enabled: true,
      provider: "anthropic",
    });
    expect(response.status).toBe(400);
  });
});
