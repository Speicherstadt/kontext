/**
 * KI-Spamfilter: Stalwart Enterprise asks a language model about the mails its own spam filter is
 * unsure of (crates/spam-filter/src/analysis/ai/mod.rs, gate.rs of stalwartlabs/stalwart v1.1.0).
 * Two management objects hold it (crates/registry/src/schema/structs.rs):
 * - `AiModel` (a list): the provider as `@type` (OpenAi, Anthropic, Gemini, Ollama), `name`,
 *   `model`, `url` (empty: the provider's default, crates/common/src/enterprise/ai/config.rs) and
 *   `apiKey` (SecretKeyOptional; Stalwart answers it masked). Kontext keeps one, named MODEL_NAME.
 * - `SpamAi` (a singleton): `Disable`, or `Enable` with `mode` (Automatic: the verdict counts in
 *   the spam score; Shadow: only written into the mail), `tiers` (the models in order) and
 *   `addHeader` (the X-Spam-AI header that src/lib/spam-ai.ts reads). Everything else keeps
 *   Stalwart's defaults (SpamAiProperties::default, structs_impl.rs): categories, questions and
 *   the condition that only borderline mails go to the model.
 * An update that changes `@type` starts the object over from its defaults
 * (crates/jmap/src/registry/set.rs), so a new provider needs a new key. Stalwart reads both at
 * start and on ReloadSettings, and only with a valid license (crates/common/src/enterprise/config.rs).
 * Rights: sysAiModel*, sysSpamAi* (stalwart-setup.ts).
 *
 * The model is asked either at the company's access (ai-access.ts), of which Stalwart then holds a
 * copy that spam-ai-sync.ts keeps up to date, or at a provider of the filter's own. Where the
 * environment sets the access (server/ai/policy.ts), only that one is allowed.
 */
import { Hono } from "hono";
import { z } from "zod";
import { type AiConnection, defaultModel, recipientOf } from "../ai/connection";
import type { AiPolicy } from "../ai/policy";
import type { Result } from "./accounts";
import { bad, bodyOf, type CompanyDeps, type Env, FIXED_BY_SERVER } from "./context";
import { firstError, type Invocation, resultOf, type SetResult } from "./management";
import type { CompanySettings } from "./settings";

type Request = (methodCalls: Invocation[]) => Promise<Invocation[]>;

/** How Kontext finds its own model among those an admin may have made in Stalwart. */
export const MODEL_NAME = "Kontext-Spamfilter";

export const SPAM_AI_PROVIDERS = ["anthropic", "openai", "gemini", "ollama"] as const;
export type SpamAiProvider = (typeof SPAM_AI_PROVIDERS)[number];
/** "company": the access the assistant uses too. */
export type SpamAiSource = SpamAiProvider | "company";

/** Stalwart's `@type` of AiModel per provider (AiModelType, enums.rs). */
const MODEL_TYPE: Record<SpamAiProvider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAi",
  gemini: "Gemini",
  ollama: "Ollama",
};

const providerOf = (type: string | undefined): SpamAiProvider | undefined =>
  SPAM_AI_PROVIDERS.find((provider) => MODEL_TYPE[provider] === type);

export type SpamAiMode = "automatic" | "shadow";

export type RawModel = {
  id: string;
  "@type": string;
  name?: string;
  model?: string;
  url?: string | null;
  apiKey?: { "@type": string } | null;
};

export type RawSpamAi = {
  "@type": string;
  mode?: string;
  tiers?: Record<string, { modelId?: string }>;
};

export type CompanyAccessView = {
  /** Who the company's access asks; null while there is none. */
  recipient: string | null;
  /** The model to start with there; empty where its name is not known. */
  model: string;
  /** The environment sets the access: no other provider is allowed. */
  only: boolean;
  /** What the environment fixes; null leaves it to the Firmenverwaltung. */
  enabledFixed: boolean | null;
  modelFixed: string | null;
};

/** What the form shows; the key itself never leaves Stalwart. */
export type SpamAiView = {
  /** False when the server's key lacks the rights (setup command not run again). */
  known: boolean;
  enabled: boolean;
  provider: SpamAiSource | null;
  model: string;
  url: string;
  hasKey: boolean;
  mode: SpamAiMode;
  /** Switched on in Stalwart with a model Kontext did not set up. */
  external: boolean;
  /** What the company and the server's environment give, whatever Stalwart has. */
  company: CompanyAccessView;
};

const UNKNOWN: Omit<SpamAiView, "company"> = {
  known: false,
  enabled: false,
  provider: null,
  model: "",
  url: "",
  hasKey: false,
  mode: "automatic",
  external: false,
};

const hasSecret = (key: RawModel["apiKey"]): boolean => Boolean(key && key["@type"] !== "None");

const firstTierModel = (spamAi: RawSpamAi | undefined): string | undefined =>
  Object.entries(spamAi?.tiers ?? {}).sort(([a], [b]) => Number(a) - Number(b))[0]?.[1].modelId;

export const ownModelIn = (models: RawModel[]) => models.find((model) => model.name === MODEL_NAME);

/** The provider and address of the company's access as Stalwart takes them. */
const companyTarget = ({ provider, url }: Pick<AiConnection, "provider" | "url">) => ({
  "@type": MODEL_TYPE[provider],
  // At an address with a path, Stalwart adds "/messages" alone where the assistant's client adds
  // "/v1/messages"; for OpenAI both add "/chat/completions" (Endpoint::resolve, ai/config.rs).
  url: provider === "anthropic" && url ? `${url.replace(/\/+$/, "")}/v1` : url || null,
  // "Generic" leaves out what only OpenAI itself understands (max_completion_tokens, ai/openai.rs).
  ...(provider === "openai" ? { profile: url ? "Generic" : "OpenAi" } : {}),
});

/** Whether Kontext's model in Stalwart still asks this access: an admin may change it there. */
export const asksAccess = (own: RawModel | undefined, access: AiConnection | null): boolean => {
  if (!own || !access) return false;
  const target = companyTarget(access);
  return own["@type"] === target["@type"] && (own.url || null) === target.url;
};

/** The form's state from what Stalwart has, and the access it got from Kontext. Pure. */
export const toView = (
  models: RawModel[],
  spamAi: RawSpamAi | undefined,
  given: AiConnection | null,
): Omit<SpamAiView, "company"> => {
  const own = ownModelIn(models);
  const enabled = spamAi?.["@type"] === "Enable";
  const company = asksAccess(own, given);
  return {
    known: true,
    enabled,
    provider: company ? "company" : (providerOf(own?.["@type"]) ?? null),
    model: own?.model ?? "",
    url: company ? "" : (own?.url ?? ""),
    // One made for another address (in Stalwart) does not stay, see modelObject.
    hasKey: !company && hasSecret(own?.apiKey) && !own?.url,
    mode: spamAi?.mode === "Shadow" ? "shadow" : "automatic",
    external: enabled && firstTierModel(spamAi) !== own?.id,
  };
};

export const spamAiSchema = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(false) }),
  z.object({
    enabled: z.literal(true),
    provider: z.enum([...SPAM_AI_PROVIDERS, "company"]),
    model: z.string().trim().min(1).max(200),
    /** Empty: the provider's own address; for Ollama the server it runs on. */
    url: z.union([z.literal(""), z.string().trim().url().max(500)]).optional(),
    /** A new key; left out, the saved one stays (same provider). */
    apiKey: z.string().trim().min(8).max(400).optional(),
    mode: z.enum(["automatic", "shadow"]),
  }),
]);
export type SpamAiInput = z.infer<typeof spamAiSchema>;
export type SpamAiSettings = Extract<SpamAiInput, { enabled: true }>;

/** What Kontext gives Stalwart besides the form: the access now, and the one Stalwart has. */
export type Accesses = { access: AiConnection | null; given: AiConnection | null };

/** The AiModel to write; without a key the saved one stays (a patch of the same provider). */
export const modelObject = (
  input: SpamAiSettings,
  own: RawModel | undefined,
  { access, given }: Accesses,
): Result<Record<string, unknown>> => {
  const named = { name: MODEL_NAME, model: input.model };
  if (input.provider === "company") {
    if (!access) return { ok: false, error: "Erst den Zugang zum Sprachmodell eintragen." };
    const apiKey = access.apiKey
      ? { "@type": "Value", secret: access.apiKey }
      : { "@type": "None" };
    return { ok: true, value: { ...companyTarget(access), ...named, apiKey } };
  }
  const url = input.url || null;
  // The saved key stays only where it already goes, and never the company's.
  const keeps =
    providerOf(own?.["@type"]) === input.provider &&
    (own?.url || null) === url &&
    hasSecret(own?.apiKey) &&
    !asksAccess(own, given);
  if (!input.apiKey && !keeps && input.provider !== "ollama")
    return { ok: false, error: "API-Schlüssel fehlt." };
  return {
    ok: true,
    value: {
      "@type": MODEL_TYPE[input.provider],
      ...named,
      url,
      ...(input.provider === "openai" ? { profile: "OpenAi" } : {}),
      ...(input.apiKey ? { apiKey: { "@type": "Value", secret: input.apiKey } } : {}),
    },
  };
};

/** SpamAi switched on with Kontext's model as the only tier, or off. */
export const spamAiObject = (input: SpamAiInput, modelId?: string) =>
  input.enabled && modelId
    ? {
        "@type": "Enable",
        mode: input.mode === "shadow" ? "Shadow" : "Automatic",
        tiers: { "0": { modelId } },
        addHeader: true,
      }
    : { "@type": "Disable" };

const RELOAD: Invocation = ["x:Action/set", { create: { r: { "@type": "ReloadSettings" } } }, "0"];

type Store = Pick<CompanySettings, "spamAiAccess" | "saveSpamAiAccess">;

export const createSpamAi = (request: Request, store: Store) => {
  const set = async (method: string, args: Record<string, unknown>): Promise<SetResult> =>
    (await request([[method, args, "0"]]))[0]![1] as SetResult;

  const load = async (): Promise<{ models: RawModel[]; spamAi: RawSpamAi | undefined }> => {
    const [models, spamAi] = await request([
      ["x:AiModel/get", { ids: null }, "m"],
      ["x:SpamAi/get", { ids: ["singleton"] }, "s"],
    ]);
    return {
      models: (models![1].list ?? []) as RawModel[],
      spamAi: (spamAi![1].list as RawSpamAi[] | undefined)?.[0],
    };
  };

  const read = async (): Promise<Omit<SpamAiView, "company">> => {
    try {
      const { models, spamAi } = await load();
      return toView(models, spamAi, await store.spamAiAccess());
    } catch {
      return UNKNOWN;
    }
  };

  /** Writes the model (created or updated in place), and remembers whose access it asks. */
  const saveModel = async (
    input: SpamAiSettings,
    access: AiConnection | null,
  ): Promise<Result<string>> => {
    const own = ownModelIn((await load()).models);
    const value = modelObject(input, own, { access, given: await store.spamAiAccess() });
    if (!value.ok) return value;
    const result = await set(
      "x:AiModel/set",
      own ? { update: { [own.id]: value.value } } : { create: { m: value.value } },
    );
    const error = firstError(result);
    if (error) return { ok: false, error };
    await store.saveSpamAiAccess(input.provider === "company" ? access : null);
    const id = own?.id ?? result.created?.m?.id;
    return id ? { ok: true, value: id } : { ok: false, error: "KI-Modell nicht angelegt." };
  };

  const applySpamAi = async (input: SpamAiInput, modelId?: string): Promise<Result<null>> => {
    const written = resultOf(
      await set("x:SpamAi/set", { update: { singleton: spamAiObject(input, modelId) } }),
    );
    // Stalwart builds the models and the filter anew only here; a bad URL or key shows up now.
    return written.ok ? resultOf((await request([RELOAD]))[0]![1] as SetResult) : written;
  };

  const save = async (input: SpamAiInput, access: AiConnection | null): Promise<Result<null>> => {
    if (!input.enabled) return applySpamAi(input);
    const model = await saveModel(input, access);
    return model.ok ? applySpamAi(input, model.value) : model;
  };

  /** Off, and Kontext's model with its key gone from Stalwart. */
  const remove = async (): Promise<Result<null>> => {
    const off = await applySpamAi({ enabled: false });
    if (!off.ok) return off;
    const own = ownModelIn((await load()).models);
    const gone = own ? resultOf(await set("x:AiModel/set", { destroy: [own.id] })) : off;
    if (gone.ok) await store.saveSpamAiAccess(null);
    return gone;
  };

  return { load, read, save, remove };
};

export type SpamAi = ReturnType<typeof createSpamAi>;

const ENTERPRISE_ONLY = "Der KI-Spamfilter braucht Stalwart Enterprise.";

/** What the form may offer, by the company's access and the environment. */
const companyView = async (ai: AiPolicy): Promise<CompanyAccessView> => {
  const { value: access, fixed } = await ai.connection();
  return {
    recipient: access && recipientOf(access),
    model: ai.spamAi.model ?? (access && defaultModel(access, "spamAi")) ?? "",
    only: fixed,
    enabledFixed: ai.spamAi.enabled,
    modelFixed: ai.spamAi.model,
  };
};

/** Whether the environment leaves this to the Firmenverwaltung. */
const isAllowed = (input: SpamAiInput, { only, enabledFixed, modelFixed }: CompanyAccessView) =>
  (enabledFixed === null || enabledFixed === input.enabled) &&
  (!input.enabled ||
    ((!only || input.provider === "company") &&
      (modelFixed === null || modelFixed === input.model)));

/** The Firmenverwaltung's routes; behind its check (routes.ts). Changes only with Enterprise. */
export const spamAiRoutes = (
  spamAi: SpamAi,
  { ai, edition }: Pick<CompanyDeps, "ai" | "edition">,
) => {
  const app = new Hono<Env>();
  const view = async (): Promise<SpamAiView> => {
    const [stalwart, company] = await Promise.all([spamAi.read(), companyView(ai)]);
    return { ...stalwart, company };
  };
  const enterprise = async () => (edition ? await edition() : "unknown") === "enterprise";
  const answer = async (result: Result<null>) =>
    result.ok ? Response.json(await view()) : bad(result.error);

  app.get("/", async (c) => c.json(await view()));
  app.put("/", async (c) => {
    if (!(await enterprise())) return c.json({ error: ENTERPRISE_ONLY }, 403);
    const body = await bodyOf(c, spamAiSchema);
    if (!body) return bad("Anbieter, Modell oder Adresse fehlt.");
    if (!isAllowed(body, await companyView(ai))) return c.json({ error: FIXED_BY_SERVER }, 403);
    return answer(await spamAi.save(body, (await ai.connection()).value));
  });
  app.delete("/", async (c) => {
    if (!(await enterprise())) return c.json({ error: ENTERPRISE_ONLY }, 403);
    if (ai.spamAi.enabled) return c.json({ error: FIXED_BY_SERVER }, 403);
    return answer(await spamAi.remove());
  });
  return app;
};
