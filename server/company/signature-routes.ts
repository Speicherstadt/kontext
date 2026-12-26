/** The company signatures: kept here, the one for new mails written into every sender address. */
import { Hono } from "hono";
import { z } from "zod";
import { applied, bad, bodyOf, type CompanyDeps, type Env } from "./context";
import { byteLength, SIGNATURE_MAX_BYTES } from "./signature";
import { applySignature } from "./signature-apply";
import type { SignatureTemplates } from "./signature-store";

const id = z.string().min(1).max(64);
const name = z.string().trim().max(120);
const html = z.string().refine((value) => byteLength(value) <= SIGNATURE_MAX_BYTES);
const text = z.string().max(20_000);

/** The template for new mails; without the rest, that stays as it is. */
const body = z.object({
  html,
  text,
  id: id.optional(),
  name: name.optional(),
  /** The other templates. */
  more: z.array(z.object({ id, name, html, text })).max(19).optional(),
  /** For replies and forwards: a template's id, "none", or null for the one of new mails. */
  reply: id.nullable().optional(),
  /** Also write it into everybody's signature now. */
  apply: z.boolean().default(false),
});

const merged = (
  { templates: [main, ...more], reply }: SignatureTemplates,
  changed: z.infer<typeof body>,
): SignatureTemplates => ({
  templates: [
    {
      id: changed.id ?? main?.id ?? "main",
      name: changed.name ?? main?.name ?? "",
      html: changed.html,
      text: changed.text,
    },
    ...(changed.more ?? more),
  ],
  reply: changed.reply === undefined ? reply : changed.reply,
});

export const signatureRoutes = ({ mailstore, settings, signatureDetails }: CompanyDeps) => {
  const app = new Hono<Env>();

  app.get("/", async (c) => {
    const { templates, reply } = await settings.signatures();
    const [main = { id: "main", name: "", html: "", text: "" }, ...more] = templates;
    return c.json({ ...main, more, reply });
  });

  app.put("/", async (c) => {
    const changed = await bodyOf(c, body);
    if (!changed) return bad("Angaben unvollständig.");
    const before = await settings.signatures();
    const next = merged(before, changed);
    if (new Set(next.templates.map((template) => template.id)).size < next.templates.length)
      return bad("Angaben unvollständig.");
    // Saved but not applied yet, the previous one is still in everybody's addresses.
    const known = [...(await settings.publishedSignatures()).templates, ...before.templates];
    await settings.saveSignatures(next);
    applied(c);
    if (!changed.apply) return c.json({ updated: 0 });
    await settings.publishSignatures();
    const people = c.get("loaded").company.employees.filter((e) => e.active);
    const results = await Promise.all(
      people.map(async (person) =>
        applySignature(mailstore, person.id, next.templates[0]!, {
          details: await signatureDetails.of(person.id),
          known: [...known, ...next.templates],
        }).catch((error: Error) => {
          console.warn(`Signatur für ${person.id} nicht übernommen: ${error.message}`);
          return false;
        }),
      ),
    );
    const failed = results.filter((ok) => !ok).length;
    if (failed) return bad(`Bei ${failed} Personen nicht übernommen.`);
    return c.json({ updated: people.length });
  });

  return app;
};
