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

/** Unsichtbare Zeichen (Zero-Width-Space, weiches Trennzeichen, Word Joiner …). */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;

/**
 * Ein Name als seine Wörter, damit Schreibweisen desselben Namens gleich sind: Groß- und
 * Kleinschreibung, Akzente, Umlaute (ü/ue), Satzzeichen, Reihenfolge („Weber, Jonas“) und
 * Homoglyphen (lib/lookalike.ts) zählen nicht. Unsichtbare Zeichen (Default_Ignorable_Code_Point,
 * etwa Zero-Width-Space oder weiches Trennzeichen) fallen zuerst weg: Sie teilten sonst ein Wort,
 * das die Liste ungeteilt zeigt.
 */
export const nameKey = (text: string): string =>
  text
    .replace(INVISIBLE, "")
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    // Umlaute erst nach dem Skeleton (NFD): auch ein ü aus einem Homoglyphen (ϋ) wird ue.
    .map((word) =>
      skeleton(word)
        .replace(/([aou])\u0308/g, "$1e")
        .replace(/ß/g, "ss")
        .replace(/\p{M}/gu, ""),
    )
    .filter(Boolean)
    .sort()
    .join(" ");

/** Adressen im Anzeigenamen („jonas@firma.de“ <x@example.net>). */
const ADDRESS = /[^\s<>()[\]"',;:]+@[^\s<>()[\]"',;:]+/g;

/**
 * Der Kollege, dessen Name (mindestens zwei Wörter, „Max“ allein passt auf zu viele) oder Adresse
 * im Anzeigenamen steht, beides auch aus Homoglyphen, während die Adresse fremd ist: weder seine
 * noch eine unter den eigenen Domains, unter denen auch die Aliase liegen, die JMAP nicht nennt.
 */
export const impersonatedColleague = (
  from: EmailAddress | undefined,
  colleagues: readonly Colleague[],
  ownDomains: readonly string[],
): Colleague | undefined => {
  if (!from?.name || !ownDomains.length || !isExternal(from.email, ownDomains)) return undefined;
  // Ohne unsichtbare Zeichen, sonst gliche „jo<ZWSP>nas@firma.de“ der Adresse nur fürs Auge.
  const name = from.name.replace(INVISIBLE, "");
  const named = name.match(ADDRESS) ?? [];
  const key = nameKey(name.replace(ADDRESS, " "));
  return colleagues.find(
    (colleague) =>
      !sameAddress(colleague.email, from.email) &&
      (named.some((address) => skeleton(address) === skeleton(colleague.email)) ||
        (nameKey(colleague.name).includes(" ") && nameKey(colleague.name) === key)),
  );
};
