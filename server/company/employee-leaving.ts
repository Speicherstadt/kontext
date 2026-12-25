/** Jemand geht: das Konto sperren und das Postfach übergeben, mit Stalwart Enterprise auch löschen. */
import type { Hono } from "hono";
import { z } from "zod";
import { OFFBOARDING_SCRIPT, offboardingScript } from "../rules/offboarding";
import { permissionsValue } from "./accounts";
import { bad, bodyOf, type CompanyDeps, type Env, noted, notFound, userOf } from "./context";
import type { createEndingSessions } from "./ending-sessions";
import { type createChanging, mailboxesOf } from "./mailbox-people";
import { FULL_ACCESS, sharePatches } from "./sharing";

const offboarding = z.object({
  /** Who gets full access to all folders of the mailbox. */
  handoverTo: z.string().max(64).nullable(),
  /** Who gets new mail instead. */
  forwardTo: z.string().max(64).nullable(),
  reply: z.object({ subject: z.string().max(500), text: z.string().max(20_000) }).nullable(),
});

type LeavingDeps = Pick<CompanyDeps, "management" | "mailstore" | "edition"> & {
  endingSessions: ReturnType<typeof createEndingSessions>;
  changing: ReturnType<typeof createChanging>;
};

export const addLeavingRoutes = (
  app: Hono<Env>,
  { management, mailstore, edition, endingSessions, changing }: LeavingDeps,
) => {
  /**
   * Someone leaves: access locked, the mailbox handed over, new mail forwarded and answered.
   * Nothing is deleted; the mailbox and its mail stay.
   */
  app.post("/:id/offboarding", async (c) => {
    const loaded = c.get("loaded");
    const user = userOf(loaded, c.req.param("id"));
    if (!user) return notFound();
    if (user.id === loaded.selfId)
      return bad("Das eigene Konto kann sich nicht selbst aussperren.");
    const body = await bodyOf(c, offboarding);
    if (!body) return bad("Angaben unvollständig.");
    const heir = body.handoverTo ? userOf(loaded, body.handoverTo) : null;
    const forward = body.forwardTo ? userOf(loaded, body.forwardTo) : null;
    if ((body.handoverTo && !heir) || (body.forwardTo && !forward)) {
      return bad("Unbekannte Person.");
    }

    const locked = await endingSessions(user.emailAddress ?? "", () =>
      changing(mailboxesOf(loaded, user.id), async () =>
        noted(
          c,
          await management.updateAccounts({
            [user.id]: { permissions: permissionsValue(false, user.permissions) },
          }),
        ),
      ),
    );
    if (!locked.ok) return bad(locked.error);

    if (heir) {
      const folders = (await mailstore.listFolders([user.id]))[user.id] ?? [];
      const shared = await mailstore.updateFolders(
        user.id,
        sharePatches(folders, [heir.id], FULL_ACCESS, []),
      );
      if (!shared.ok) return bad(shared.error);
    }
    const script = offboardingScript({
      forwardTo: forward?.emailAddress ?? null,
      reply: body.reply,
    });
    if (script) {
      const sieve = await mailstore.setSieveScript(user.id, OFFBOARDING_SCRIPT, script);
      if (!sieve.ok) return bad(sieve.error);
    }
    return c.json({ ok: true });
  });

  /**
   * Deletes the person's account, only with Stalwart Enterprise: with a retention it can be
   * recovered for that long (deleted-accounts.ts). Community offers leaving instead (offboarding),
   * so that nothing there is gone for good by one click.
   */
  app.delete("/:id", async (c) => {
    if ((await edition?.()) !== "enterprise") {
      return c.json({ error: "Konten löschen gibt es nur mit Stalwart Enterprise." }, 403);
    }
    const loaded = c.get("loaded");
    const user = userOf(loaded, c.req.param("id"));
    if (!user) return notFound();
    if (user.id === loaded.selfId) return bad("Das eigene Konto lässt sich nicht löschen.");
    const result = await endingSessions(user.emailAddress ?? "", () =>
      changing(mailboxesOf(loaded, user.id), async () =>
        noted(c, await management.destroyAccount(user.id)),
      ),
    );
    if (!result.ok) return bad(result.error);
    return c.json({ ok: true });
  });
};
