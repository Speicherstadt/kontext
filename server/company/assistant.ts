/**
 * The assistant in the chat (server/assistant/), switched on by the Firmenverwaltung for everyone,
 * and the model it asks at the company's access (ai-access.ts). What the environment fixes
 * (server/ai/policy.ts) stays as it is.
 */
import { Hono } from "hono";
import { z } from "zod";
import { defaultModel, isClaudeItself, recipientOf } from "../ai/connection";
import { bad, bodyOf, type CompanyDeps, type Env, FIXED_BY_SERVER } from "./context";

/** The models one can pick: Sonnet for most, Haiku cheaper, Opus for more demanding questions. */
export const ASSISTANT_MODELS = [
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
  "claude-opus-5-5",
] as const;

const assistantSchema = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(false) }),
  /** At Anthropic itself one of ASSISTANT_MODELS; elsewhere whatever it is called there. */
  z.object({ enabled: z.literal(true), model: z.string().trim().min(1).max(200) }),
]);
export type AssistantInput = z.infer<typeof assistantSchema>;

export type AssistantView = {
  /** Who the access asks; null while there is none. */
  recipient: string | null;
  /** Claude at Anthropic itself: the model is picked from a list. */
  picksModel: boolean;
  enabled: boolean;
  /** Empty while the access needs one that nobody chose. */
  model: string;
  /** The server's environment decides; the form only shows it. */
  enabledFixed: boolean;
  modelFixed: boolean;
};

/** The Firmenverwaltung's routes; behind its check (routes.ts). */
export const assistantRoutes = ({ ai, settings }: CompanyDeps) => {
  const app = new Hono<Env>();
  const load = async () => {
    const [{ value: access }, enabled, model] = await Promise.all([
      ai.connection(),
      ai.assistant.enabled(),
      ai.assistant.model(),
    ]);
    return { access, enabled, model };
  };
  const view = async (): Promise<AssistantView> => {
    const { access, enabled, model } = await load();
    return {
      recipient: access && recipientOf(access),
      picksModel: access !== null && isClaudeItself(access),
      enabled: access !== null && enabled.value,
      model: model.value ?? (access && defaultModel(access, "assistant")) ?? "",
      enabledFixed: enabled.fixed,
      modelFixed: model.fixed,
    };
  };
  app.get("/", async (c) => c.json(await view()));
  app.put("/", async (c) => {
    const body = await bodyOf(c, assistantSchema);
    if (!body) return bad("Modell fehlt.");
    const { access, enabled, model } = await load();
    if (enabled.fixed && body.enabled !== enabled.value)
      return c.json({ error: FIXED_BY_SERVER }, 403);
    if (body.enabled) {
      if (!access) return bad("Erst den Zugang zum Sprachmodell eintragen.");
      if (model.fixed && body.model !== model.value) return c.json({ error: FIXED_BY_SERVER }, 403);
      if (
        !model.fixed &&
        isClaudeItself(access) &&
        !(ASSISTANT_MODELS as readonly string[]).includes(body.model)
      )
        return bad("Dieses Modell gibt es nicht.");
      const { provider, url } = access;
      if (!model.fixed) await settings.saveAssistantModel({ provider, url, model: body.model });
    }
    if (!enabled.fixed) await settings.saveAssistantEnabled(body.enabled);
    return c.json(await view());
  });
  return app;
};
