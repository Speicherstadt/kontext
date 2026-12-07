/**
 * Kollegenname von fremder Adresse: Beim CEO-Betrug schreibt jemand als „Jonas Weber“ von
 * <jw.chef@freemail.example>. Die Adresse ist echt, täuschen soll nur der Anzeigename (RFC 5322
 * §3.4 `display-name`), den die Liste groß zeigt. Rein.
 */

import type { EmailAddress } from "@/model/jmap";
import { sameAddress } from "./addresses";
import { isExternal } from "./external-hint";
import { skeleton } from "./lookalike";

/** Eine Person der Firma (JMAP-Principal `individual`) mit vollem Namen und Adresse. */
export type Colleague = { name: string; email: string };

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/**
 * Ein Name als seine Wörter, damit Schreibweisen desselben Namens gleich sind: Groß- und
 * Kleinschreibung, Akzente, Umlaute (ü/ue), Satzzeichen, Reihenfolge („Weber, Jonas“) und
 * Homoglyphen (lib/lookalike.ts) zählen nicht. Unsichtbare Zeichen (Default_Ignorable_Code_Point,
 * etwa Zero-Width-Space oder weiches Trennzeichen) fallen zuerst weg: Sie teilten sonst ein Wort,
 * das die Liste ungeteilt zeigt.
 */
export const nameKey = (text: string): string =>
  text
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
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

/** Adressen im Anzeigenamen („jonas@firma.de“ <x@example.net>). */
const ADDRESS = /[^\s<>()[\]"',;:]+@[^\s<>()[\]"',;:]+/g;

/**
 * Der Kollege, dessen Name (mindestens zwei Wörter, „Max“ allein passt auf zu viele) oder Adresse
 * im Anzeigenamen steht, während die Adresse fremd ist: weder seine noch eine unter den eigenen
 * Domains, unter denen auch die Aliase liegen, die JMAP nicht nennt.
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
