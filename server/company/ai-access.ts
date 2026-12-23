/**
 * The company's access to a language model, set up by the Firmenverwaltung for everyone: Claude,
 * or an API in OpenAI's format, also at an address of one's own, with the company's key. The
 * assistant in the chat (assistant.ts) and the KI-Spamfilter (spam-ai.ts) ask it. The key is
 * sealed in company_setting (settings.ts) and never goes back to the browser; the form only learns
 * whether there is one and how it ends. What the environment sets (server/ai/policy.ts) stays.
 */
import { Hono } from "hono";
import { z } from "zod";
import {
  AI_PROVIDERS,
  type AiConnection,
  type AiProvider,
  HTTP_URL,
  mayLackKey,
  sameTarget,
} from "../ai/connection";
import { bad, bodyOf, type CompanyDeps, type Env, FIXED_BY_SERVER } from "./context";

const accessSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  /** Empty: the provider's own address. */
  url: z.union([
    z.literal(""),
    z
      .string()
      .trim()
      .max(500)
      .pipe(z.url({ protocol: HTTP_URL })),
  ]),
  /** A new key; left out, the saved one stays (same provider and address). */
  apiKey: z.string().trim().min(8).max(400).optional(),
});
export type AiAccessInput = z.infer<typeof accessSchema>;

/** The access without its key: only how it ends, for a key long enough to stay secret. */
export type ConnectionView = {
  provider: AiProvider;
  url: string;
  hasKey: boolean;
  keyEnd: string;
};

/** `fixed`: the server's environment sets it, the form only shows it. */
export type AiAccessView = { connection: ConnectionView | null; fixed: boolean };

const KEY_LENGTH_TO_SHOW = 20;

const connectionView = (connection: AiConnection | null): ConnectionView | null =>
  connection && {
    provider: connection.provider,
    url: connection.url,
    hasKey: connection.apiKey !== "",
    keyEnd: connection.apiKey.length >= KEY_LENGTH_TO_SHOW ? connection.apiKey.slice(-4) : "",
  };

/**
 * The access to save, or null without the key it needs. The saved key stays only with its
 * address: sent to another one, whoever runs that would learn it.
 */
const connectionToSave = (
  { provider, url, apiKey }: AiAccessInput,
  saved: AiConnection | null,
): AiConnection | null => {
  const target = { provider, url };
  const key = apiKey ?? (saved && sameTarget(saved, target) ? saved.apiKey : "");
  return key || mayLackKey(target) ? { ...target, apiKey: key } : null;
};

/** The Firmenverwaltung's routes; behind its check (routes.ts). */
export const aiAccessRoutes = ({ ai, settings, syncSpamAi }: CompanyDeps) => {
  const app = new Hono<Env>();
  const view = async (): Promise<AiAccessView> => {
    const { value, fixed } = await ai.connection();
    return { connection: connectionView(value), fixed };
  };
  /** Saves it; Stalwart, which has a copy for the spam filter, follows. */
  const save = async (connection: AiConnection | null) => {
    await settings.saveAiConnection(connection);
    await syncSpamAi?.();
  };
  app.get("/", async (c) => c.json(await view()));
  app.put("/", async (c) => {
    if ((await ai.connection()).fixed) return c.json({ error: FIXED_BY_SERVER }, 403);
    const body = await bodyOf(c, accessSchema);
    if (!body) return bad("Die Adresse oder der Schlüssel ist falsch.");
    const connection = connectionToSave(body, await settings.aiConnection());
    if (!connection) return bad("API-Schlüssel fehlt.");
    await save(connection);
    return c.json(await view());
  });
  app.delete("/", async (c) => {
    if ((await ai.connection()).fixed) return c.json({ error: FIXED_BY_SERVER }, 403);
    await save(null);
    return c.json(await view());
  });
  return app;
};
