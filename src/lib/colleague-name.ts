/**
 * Kollegenname von fremder Adresse: Beim CEO-Betrug schreibt jemand als „Jonas Weber“ von
 * <jw.chef@freemail.example>. Die Adresse ist echt, täuschen soll nur der Anzeigename (RFC 5322
 * §3.4 `display-name`), den die Liste groß zeigt. Rein.
 */

import type { EmailAddress } from "@/model/jmap";
import { sameAddress } from "./addresses";
import { isExternal } from "./external-hint";
import { skeleton } from "./lookalike";

/** A person of the company (JMAP principal `individual`) with the full name and the address. */
export type Colleague = { name: string; email: string };

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/**
 * A name as its words, so that spellings of the same name compare alike: case, accents, umlauts
 * (ü/ue), punctuation, order („Weber, Jonas“) and homoglyphs (lib/lookalike.ts) do not count.
 */
export const nameKey = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[äöüß]/g, (char) => UMLAUTS[char]!)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => skeleton(word).replace(/\p{M}/gu, ""))
    .sort()
    .join(" ");

/** Addresses written into a display name ("jonas@firma.de" <x@example.net>). */
const ADDRESS = /[^\s<>()[\]"',;:]+@[^\s<>()[\]"',;:]+/g;

/**
 * The colleague whose name (two words at least, „Max“ alone fits too many) or address the
 * sender's display name carries while the address is a foreign one: neither the colleague's nor
 * one under the company's own domains, which also holds the aliases JMAP does not list.
 */
export const impersonatedColleague = (
  from: EmailAddress | undefined,
  colleagues: readonly Colleague[],
  ownDomains: readonly string[],
): Colleague | undefined => {
  if (!from?.name || !ownDomains.length || !isExternal(from.email, ownDomains)) return undefined;
  const named = from.name.match(ADDRESS) ?? [];
  const key = nameKey(from.name.replace(ADDRESS, " "));
  return colleagues.find(
    (colleague) =>
      !sameAddress(colleague.email, from.email) &&
      (named.some((address) => sameAddress(address, colleague.email)) ||
        (nameKey(colleague.name).includes(" ") && nameKey(colleague.name) === key)),
  );
};
