/**
 * Where the composer's draft lies. A draft cannot move between accounts (Email/set works in one
 * account, RFC 8621 §4.6), so when the sender changes to or from a shared mailbox's address, the
 * next save writes the draft in the new account and then removes the one left in the old.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { useToast } from "@/components/ui/toast";
import { assertSetOrGone, type JmapClient } from "@/jmap/client";
import { draftSwap, type SavedDraft } from "@/lib/send-route";
import { m } from "@/paraglide/messages";
import type { ComposerState } from "./composer-state";

type Remover = { client: JmapClient; toast: ReturnType<typeof useToast> };
type Place = Remover & { state: ComposerState; queryClient: QueryClient };

/** Destroys a saved draft in its own account; throws if it stays there. */
export const removeDraft = async (client: JmapClient, draft: SavedDraft) => {
  const result = await client.call<Record<string, unknown>>("Email/set", {
    accountId: draft.accountId,
    destroy: [draft.id],
  });
  assertSetOrGone(result, "Entwurf");
};

/**
 * Löscht einen Entwurf, den niemand mehr braucht. Bleibt er liegen, hält das nichts auf, aber es
 * steht da: Sonst sähe eine gesendete oder verworfene Mail später wie noch offen aus.
 */
export const dropDraft = ({ client, toast }: Remover, draft: SavedDraft) =>
  removeDraft(client, draft).catch(() => toast.show(m.mail_draft_left_behind(), "error"));

/**
 * The draft is now `id` in `accountId` (null: there is none any more); one left behind in
 * another account goes.
 */
export const settleDraft = async (
  { state, queryClient, ...remover }: Place,
  accountId: string,
  id: string | null,
) => {
  const { leftBehind } = draftSwap(state.savedDraft.current, accountId);
  state.savedDraft.current = id ? { accountId, id } : null;
  if (!leftBehind) return;
  await dropDraft(remover, leftBehind);
  void queryClient.invalidateQueries({ queryKey: [leftBehind.accountId, "emails"] });
};
