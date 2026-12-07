/**
 * "Vertraulich senden" to someone without a key (docs/encryption.md, building block 4): the link
 * with a code goes out only when it was chosen for exactly these recipients; else the composer asks
 * first – find the key, send by link, or send without the lock (#402).
 */
import { useState } from "react";
import { usePgpActions } from "@/features/pgp/queries";

/** The recipients without a key for whom the link was not chosen yet. */
export const missingChoice = (viaLink: string[], chosen: string[]): string[] =>
  viaLink.filter((address) => !chosen.includes(address));

export type LookupResult = { found: string[]; none: string[] };

/** Looks each address up (WKD, keys.openpgp.org) and keeps the keys found. */
export const findKeys = async (
  addresses: string[],
  actions: Pick<ReturnType<typeof usePgpActions>, "lookup" | "remember">,
): Promise<LookupResult> => {
  const result: LookupResult = { found: [], none: [] };
  for (const email of addresses) {
    const { publicKey, source } = await actions.lookup(email);
    if (!publicKey) {
      result.none.push(email);
      continue;
    }
    await actions.remember({ publicKey, source: source ?? "keyserver", email });
    result.found.push(email);
  }
  return result;
};

export const useLinkChoice = (viaLink: string[]) => {
  const actions = usePgpActions();
  const [chosen, setChosen] = useState<string[]>([]);
  const [finding, setFinding] = useState(false);
  const missing = missingChoice(viaLink, chosen);
  return {
    missing,
    finding,
    /** The link for everyone who has no key now; a recipient added later is asked about again. */
    chooseLink: () => setChosen(viaLink),
    find: async (): Promise<LookupResult> => {
      setFinding(true);
      try {
        return await findKeys(missing, actions);
      } finally {
        setFinding(false);
      }
    },
  };
};
