/**
 * Firmenlogo (Stalwart Enterprise): the company logo Stalwart puts into the calendar mails it
 * sends itself. Kept in Stalwart, not in Kontext: in the singleton `x:Branding`, `logo` (struct
 * Branding in crates/registry/src/schema/structs.rs of stalwartlabs/stalwart v1.2.4; before 1.2.4
 * in `x:Enterprise`, moved on the first start by server_logo() in
 * crates/common/src/manager/migrate/v1.rs). Stalwart reads it on demand and forgets its cached
 * brand by itself when the object changes (CacheInvalidation::Branding in
 * crates/common/src/cache/invalidate.rs), so no reload is needed. Null means Stalwart's own. Only
 * with an Enterprise license does Stalwart use it (the field is Enterprise only), so the routes
 * refuse without one. Rights: sysBrandingGet, sysBrandingUpdate (stalwart-rights.ts).
 */
import { Hono } from "hono";
import { z } from "zod";
import { checkLogo, LOGO_MAX_BYTES } from "../../src/lib/company-logo";
import { limitBody } from "../body-limit";
import type { Result } from "./accounts";
import { bad, bodyOf, type CompanyDeps, type Env } from "./context";
import { firstError, type Invocation, type SetResult } from "./management";

type Request = (methodCalls: Invocation[]) => Promise<Invocation[]>;

export type BrandingView = {
  /** False when Kontext's key may not read the object (setup command not run again). */
  known: boolean;
  logo: string | null;
};

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;

export const createBranding = (request: Request) => {
  const read = async (): Promise<BrandingView> => {
    try {
      const [branding] = await request([
        ["x:Branding/get", { ids: ["singleton"], properties: ["logo"] }, "b"],
      ]);
      const singleton = (branding?.[1].list as Record<string, unknown>[] | undefined)?.[0];
      return { known: true, logo: textOrNull(singleton?.logo) };
    } catch {
      return { known: false, logo: null };
    }
  };

  const setLogo = async (logo: string | null): Promise<Result<null>> => {
    const [changed] = await request([["x:Branding/set", { update: { singleton: { logo } } }, "u"]]);
    const error = firstError(changed![1] as SetResult);
    return error ? { ok: false, error } : { ok: true, value: null };
  };

  return { read, setLogo };
};

export type Branding = ReturnType<typeof createBranding>;

const logoSchema = z.object({ logo: z.string().nullable() });

/** What the Firmenverwaltung reads for a logo Stalwart would not take. */
const LOGO_PROBLEM = {
  format: "Das Logo ist kein Bild.",
  size: "Das Logo ist größer als 256 KB.",
  type: "Das Logo muss ein PNG, JPEG, WebP oder SVG sein.",
} as const;

/** The Firmenverwaltung's routes; only with Stalwart Enterprise, where Stalwart uses them. */
export const brandingRoutes = (branding: Branding, { edition }: Pick<CompanyDeps, "edition">) => {
  const app = new Hono<Env>();
  app.use("*", async (c, next) => {
    if ((await edition?.()) !== "enterprise")
      return c.json({ error: "Nur mit einer Lizenz für Stalwart Enterprise." }, 403);
    await next();
  });

  app.get("/", async (c) => c.json(await branding.read()));
  // A base64 logo is a third larger than the file.
  app.put("/logo", limitBody(Math.ceil(LOGO_MAX_BYTES * 1.4) + 1024), async (c) => {
    const body = await bodyOf(c, logoSchema);
    if (!body) return bad("Angaben unvollständig.");
    const logo = body.logo === null ? null : checkLogo(body.logo);
    if (logo && !logo.ok) return bad(LOGO_PROBLEM[logo.problem]);
    const result = await branding.setLogo(logo ? logo.uri : null);
    return result.ok ? c.json(await branding.read()) : bad(result.error);
  });
  return app;
};
