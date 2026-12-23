/**
 * /api/assistant: the assistant in the chat (agent.ts). GET tells the app whether there is one
 * (allowed and with an API to ask, server/ai/policy.ts) and who gets the questions; POST answers
 * the last question of a conversation the app keeps.
 * The tools act with the signed-in person's own Stalwart token, so the assistant sees what they
 * see; like an agent over /mcp it saves drafts but never sends anything.
 */
import Anthropic from "@anthropic-ai/sdk";
import { Hono } from "hono";
import { z } from "zod";
import { type AssistantConnection, recipientOf } from "../ai/connection";
import { INSTRUCTIONS } from "../mcp/server";
import type { ToolContext } from "../mcp/tool";
import { TOOLS } from "../mcp/tools";
import { tokenOrUnavailable, unavailable } from "../stalwart-away";
import { askAssistant, type CreateMessage } from "./agent";
import { openAiCreate } from "./openai";

export type AssistantConfig = { create: CreateMessage; model: string; recipient: string };

export type AssistantUser = { sessionId: string; userId: string; email: string };

export type AssistantDeps = {
  /** The API to ask with its model, or null while there is none or the assistant is off. */
  configOf: () => Promise<AssistantConfig | null>;
  userOf: (request: Request) => Promise<AssistantUser | null>;
  grants: { accessToken: (sessionId: string) => Promise<string | null> };
  /** The tools' reader and writer as the holder of this token (server/mcp/routes.ts). */
  contextFor: (token: string, email: string) => ToolContext;
  /** Whether this person may ask once more now (cost); an allowed question is counted. */
  mayAsk: (userId: string) => boolean;
  /** Whether this person's assistant may make one more change now. */
  mayWrite: (userId: string) => boolean;
  now?: () => Date;
};

const askSchema = z.object({
  messages: z
    .array(
      z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(8000) }),
    )
    .min(1)
    .max(40)
    .refine((turns) => turns.at(-1)?.role === "user", "Die letzte Nachricht ist keine Frage."),
});

/** Kontext's own instructions for agents, plus who asks and what day it is. */
export const systemPrompt = (email: string, now: Date) =>
  [
    INSTRUCTIONS,
    `You are the assistant in Kontext's chat, talking with ${email}, who is signed in. Today is ${now.toLocaleDateString("de-DE", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "Europe/Berlin" })}.`,
    "Answer briefly, in plain text without Markdown (the chat shows text as it is). When you " +
      "saved a draft, an appointment, a contact or a task, say where it is. Ask back when a " +
      "request is unclear instead of guessing a customer or an address.",
  ].join("\n\n");

/** The SDK's messages.create with this key; the SDK retries rate limits and overload itself. */
const anthropicCreate = ({ url, apiKey }: AssistantConnection): CreateMessage => {
  // The questions go to the address set and to no other, as in openai.ts.
  const client = new Anthropic({
    apiKey,
    ...(url ? { baseURL: url } : {}),
    fetchOptions: { redirect: "error" },
  });
  return (params) => client.messages.create(params);
};

const createOf = (connection: AssistantConnection): CreateMessage =>
  connection.provider === "openai" ? openAiCreate(connection) : anthropicCreate(connection);

const sameApi = (a: AssistantConnection, b: AssistantConnection) =>
  a.provider === b.provider && a.url === b.url && a.apiKey === b.apiKey;

/** The config from the connection set, with one client per API rather than one per question. */
export const configFrom = (
  read: () => Promise<AssistantConnection | null>,
  createFor: (connection: AssistantConnection) => CreateMessage = createOf,
) => {
  // let: ein Client je API über die Fragen hinweg, neu erst, wenn Anbieter, Adresse oder Schlüssel wechseln
  let client: { connection: AssistantConnection; create: CreateMessage } | null = null;
  return async (): Promise<AssistantConfig | null> => {
    const connection = await read();
    if (!connection) return null;
    if (!client || !sameApi(client.connection, connection)) {
      client = { connection, create: createFor(connection) };
    }
    return {
      create: client.create,
      model: connection.model,
      recipient: recipientOf(connection),
    };
  };
};

export const createAssistantRoutes = (deps: AssistantDeps) => {
  const { configOf, userOf, grants, contextFor, mayAsk, mayWrite } = deps;
  const now = deps.now ?? (() => new Date());
  const app = new Hono();

  app.get("/", async (c) => {
    if (!(await userOf(c.req.raw))) return c.json({ error: "Nicht angemeldet" }, 401);
    const config = await configOf();
    return c.json({ enabled: config !== null, recipient: config?.recipient ?? null });
  });

  app.post("/", async (c) => {
    const user = await userOf(c.req.raw);
    if (!user) return c.json({ error: "Nicht angemeldet" }, 401);
    const config = await configOf();
    if (!config) return c.json({ error: "Kein Assistent eingerichtet" }, 404);
    const parsed = askSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Keine Frage" }, 400);
    if (!mayAsk(user.userId)) {
      return c.json({ error: "Zu viele Fragen in kurzer Zeit – bitte gleich noch einmal." }, 429);
    }
    const token = await tokenOrUnavailable(grants, user.sessionId);
    if (token === "unavailable") return unavailable();
    if (!token) return c.json({ error: "Nicht angemeldet" }, 401);
    try {
      const answer = await askAssistant(
        {
          create: config.create,
          model: config.model,
          system: systemPrompt(user.email, now()),
          tools: TOOLS,
          context: contextFor(token, user.email),
          guard: { mayWrite: async () => mayWrite(user.userId), log: async () => undefined },
        },
        parsed.data.messages,
      );
      return c.json(answer);
    } catch (error) {
      if (!(error instanceof Anthropic.APIError)) throw error;
      console.error(`Assistent: ${error.status ?? ""} ${error.message}`);
      return c.json({ error: "Der Assistent antwortet gerade nicht." }, 502);
    }
  });

  return app;
};
