/**
 * The assistant in the chat (server/assistant/), set up by the Firmenverwaltung for everyone: the
 * API it asks (Claude, or one in OpenAI's format, also at an address of one's own), the model and
 * the company's key, and whether it may be used. The key is sealed in company_setting
 * (settings.ts) and never leaves the server again; the form only learns whether there is one and
 * how it ends. What the environment fixes (server/ai/policy.ts) stays as it is.
 */
import { Hono } from "hono";
import { z } from "zod";
import {
  ASSISTANT_PROVIDERS,
  type AssistantConnection,
  type AssistantProvider,
  HTTP_URL,
  mayLackKey,
} from "../ai/connection";
import { enabledSchema } from "./agents";
import { bad, bodyOf, type CompanyDeps, type Env, FIXED_BY_SERVER } from "./context";

/** The models one can pick: Sonnet for most, Haiku cheaper, Opus for more demanding questions. */
export const ASSISTANT_MODELS = [
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
  "claude-opus-5-5",
] as const;

const assistantSchema = z
  .object({
    provider: z.enum(ASSISTANT_PROVIDERS),
    /** Empty: the provider's own address. */
    url: z.union([
      z.literal(""),
      z
        .string()
        .trim()
        .max(500)
        .pipe(z.url({ protocol: HTTP_URL })),
    ]),
    /** At Anthropic itself one of ASSISTANT_MODELS; elsewhere whatever it is called there. */
    model: z.string().trim().min(1).max(200),
    /** A new key; left out, the saved one stays (same provider and address). */
    apiKey: z.string().trim().min(8).max(400).optional(),
  })
  .refine(
    ({ provider, url, model }) =>
      provider !== "anthropic" ||
      url !== "" ||
      (ASSISTANT_MODELS as readonly string[]).includes(model),
  );

export type AssistantInput = z.infer<typeof assistantSchema>;

/** The connection without its key: only how it ends, for a key long enough to stay secret. */
export type ConnectionView = {
  provider: AssistantProvider;
  url: string;
  model: string;
  hasKey: boolean;
  keyEnd: string;
};

export type AssistantView = {
  connection: ConnectionView | null;
  /** The server's environment sets the connection, or the switch; the form only shows it. */
  connectionFixed: boolean;
  enabled: boolean;
  enabledFixed: boolean;
};

const KEY_LENGTH_TO_SHOW = 20;

export const connectionView = (connection: AssistantConnection | null): ConnectionView | null => {
  if (!connection) return null;
  const { apiKey, ...rest } = connection;
  return {
    ...rest,
    hasKey: apiKey !== "",
    keyEnd: apiKey.length >= KEY_LENGTH_TO_SHOW ? apiKey.slice(-4) : "",
  };
};

/**
 * The connection to save, or null without the key it needs. The saved key stays only with its
 * address: sent to another one, whoever runs that would learn it.
 */
export const connectionToSave = (
  input: AssistantInput,
  saved: AssistantConnection | null,
): AssistantConnection | null => {
  const { provider, url, model } = input;
  const kept = saved?.provider === provider && saved.url === url ? saved.apiKey : "";
  const apiKey = input.apiKey ?? kept;
  return apiKey || mayLackKey(input) ? { provider, url, model, apiKey } : null;
};

/** The Firmenverwaltung's routes; behind its check (routes.ts). */
export const assistantRoutes = ({ ai, settings }: CompanyDeps) => {
  const app = new Hono<Env>();
  const view = async (): Promise<AssistantView> => {
    const [connection, enabled] = await Promise.all([ai.connection(), ai.assistant()]);
    return {
      connection: connectionView(connection.value),
      connectionFixed: connection.fixed,
      enabled: enabled.value,
      enabledFixed: enabled.fixed,
    };
  };
  app.get("/", async (c) => c.json(await view()));
  app.put("/", async (c) => {
    if ((await ai.connection()).fixed) return c.json({ error: FIXED_BY_SERVER }, 403);
    const body = await bodyOf(c, assistantSchema);
    if (!body) return bad("Adresse oder Modell fehlt oder ist falsch.");
    const connection = connectionToSave(body, await settings.assistant());
    if (!connection) return bad("API-Schlüssel fehlt.");
    await settings.saveAssistant(connection);
    return c.json(await view());
  });
  app.delete("/", async (c) => {
    if ((await ai.connection()).fixed) return c.json({ error: FIXED_BY_SERVER }, 403);
    await settings.saveAssistant(null);
    return c.json(await view());
  });
  app.put("/enabled", async (c) => {
    if ((await ai.assistant()).fixed) return c.json({ error: FIXED_BY_SERVER }, 403);
    const body = await bodyOf(c, enabledSchema);
    if (!body) return bad("Angaben unvollständig.");
    await settings.saveAssistantEnabled(body.enabled);
    return c.json(await view());
  });
  return app;
};
