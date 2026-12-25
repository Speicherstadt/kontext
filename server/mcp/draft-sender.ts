/** Von welcher Adresse der Entwurf eines Agenten ausgeht. */
import { toolError } from "@speicherstadt/mcp";
import type { JmapClient } from "@/jmap/client";
import { listIdentities } from "@/jmap/mail";
import { isNotMember } from "@/jmap/scheduled";
import type { Identity } from "@/model/jmap";
import type { AccountInfo } from "./reader";

/**
 * Die Absenderadressen des Kontos. Stalwart gibt sie nur Mitgliedern (`assert_is_member`,
 * crates/jmap/src/api/request.rs): Wer das Postfach nur als Vertretung hat, erfährt den Ausweg.
 */
export const sendersIn = (client: JmapClient, account: AccountInfo): Promise<Identity[]> =>
  listIdentities(client, account.id).catch((error) => {
    if (!isNotMember(error)) throw error;
    throw toolError(
      `In ${account.name} lässt sich als Vertretung kein Entwurf anlegen: Die Absenderadressen bekommen nur Mitglieder. Im eigenen Postfach geht es (ohne accountId und replyToEmailId).`,
    );
  });

/** The sender for an account: the identity with the account's address, else its first one. */
export const senderOf = (identities: Identity[], account: AccountInfo): Identity | undefined =>
  identities.find((identity) => identity.email.toLowerCase() === account.name.toLowerCase()) ??
  identities[0];
