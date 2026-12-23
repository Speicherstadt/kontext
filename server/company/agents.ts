/**
 * KI-Agenten für die ganze Firma: whether people may connect agents of their own over MCP
 * (server/mcp/). Switching them off ends every connection at once; switched on again, everyone
 * connects anew. What the environment fixes (server/ai/policy.ts) stays as it is.
 */
import { Hono } from "hono";
import { z } from "zod";
import { bad, bodyOf, type CompanyDeps, type Env, FIXED_BY_SERVER } from "./context";

export const enabledSchema = z.object({ enabled: z.boolean() });

/** `fixed`: the server's environment decides, the form only shows it. */
export type AgentsView = { enabled: boolean; fixed: boolean };

/** The Firmenverwaltung's routes; behind its check (routes.ts). */
export const agentsRoutes = ({ ai, settings, endAgents }: CompanyDeps) => {
  const app = new Hono<Env>();
  const view = async (): Promise<AgentsView> => {
    const { value: enabled, fixed } = await ai.agents();
    return { enabled, fixed };
  };
  app.get("/", async (c) => c.json(await view()));
  app.put("/", async (c) => {
    const body = await bodyOf(c, enabledSchema);
    if (!body) return bad("Angaben unvollständig.");
    if ((await ai.agents()).fixed) return c.json({ error: FIXED_BY_SERVER }, 403);
    // First the setting, so that no new connection comes in while the others end.
    await settings.saveAgentsEnabled(body.enabled);
    if (!body.enabled) await endAgents();
    return c.json(await view());
  });
  return app;
};
