/** Anmeldung einer Person in der Firmenverwaltung: neues Passwort, Code und Passkeys zurücksetzen. */
import type { Hono } from "hono";
import { passwordKey, type Result, secondStepPatch } from "./accounts";
import { bad, type CompanyDeps, type Env, noted, notFound, userOf } from "./context";
import type { createEndingSessions } from "./ending-sessions";

const STILL_SIGNED_IN =
  "Code und Passkeys sind entfernt, aber das Abmelden ist gescheitert. Bitte noch einmal zurücksetzen.";

export const addAccessRoutes = (
  app: Hono<Env>,
  {
    management,
    endingSessions,
    makePassword,
  }: Pick<CompanyDeps, "management"> & {
    endingSessions: ReturnType<typeof createEndingSessions>;
    makePassword: () => string;
  },
) => {
  /** Nie für das eigene Konto: Die Abmeldung käme, bevor das neue Passwort zu sehen ist. */
  app.post("/:id/password", async (c) => {
    const loaded = c.get("loaded");
    const user = userOf(loaded, c.req.param("id"));
    const key = user && passwordKey(user);
    if (!user || !key) return notFound();
    if (user.id === loaded.selfId) {
      return bad("Das eigene Passwort ändern Sie unter Einstellungen → Passwort und Sicherheit.");
    }
    const password = makePassword();
    const result = await endingSessions(user.emailAddress ?? "", async () =>
      noted(
        c,
        await management.updateAccounts({
          [user.id]: { [`credentials/${key}/secret`]: password },
        }),
      ),
    );
    if (!result.ok) return bad(result.error);
    return c.json({ password });
  });

  /**
   * Nach einem verlorenen Handy: Code und Passkeys weg, in Kontext überall abgemeldet; danach reicht
   * das Passwort. Ist nichts (mehr) eingerichtet, meldet es nur ab: So holt ein zweiter Versuch das
   * Abmelden nach, wenn es beim ersten scheiterte. Das Konto wird direkt davor noch einmal gelesen: Hat
   * die Person inzwischen selbst etwas entfernt, träfe die alte Nummer sonst etwa ein App-Passwort.
   */
  app.delete("/:id/two-factor", async (c) => {
    const user = userOf(c.get("loaded"), c.req.param("id"));
    if (!user) return notFound();
    const remove = async (): Promise<Result<null>> => {
      const now = (await management.listAccounts([user.id])).find(({ id }) => id === user.id);
      const patch = now ? secondStepPatch(now) : {};
      return Object.keys(patch).length
        ? management.updateAccounts({ [user.id]: patch })
        : { ok: true, value: null };
    };
    const result = await endingSessions(user.emailAddress ?? "", async () =>
      noted(c, await remove()),
    ).catch((error: Error) => {
      if (!c.get("applied")) throw error;
      return null;
    });
    if (!result) return c.json({ error: STILL_SIGNED_IN }, 500);
    if (!result.ok) return bad(result.error);
    return c.json({ ok: true });
  });
};
