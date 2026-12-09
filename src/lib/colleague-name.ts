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
 * Die Hangul-Füllzeichen (U+115F, U+1160, U+3164, U+FFA0) sind Default_Ignorable, werden aber als
 * Lücke gezeichnet: „Jonas‹U+3164›Weber“ sieht aus wie „Jonas Weber“.
 */
const BLANK_FILLER = /[\u115F\u1160\u3164\uFFA0]/gu;

/** Eine Einbettung, ein Override oder ein Isolat (UAX #9 X2–X5c), und ob es Text rückwärts zeichnet. */
type Embedding = { isolate: boolean; reversed: boolean };

/**
 * Was die Steuerzeichen öffnen: LRE, RLE, LRO, RLO (U+202A, U+202B, U+202D, U+202E), LRI, RLI, FSI
 * (U+2066–U+2068). Rückwärts zeichnet nur der RLO; die anderen heben ihn innen auf.
 */
const OPENS = new Map<string, Embedding>([
  ["\u202A", { isolate: false, reversed: false }],
  ["\u202B", { isolate: false, reversed: false }],
  ["\u202D", { isolate: false, reversed: false }],
  ["\u202E", { isolate: false, reversed: true }],
  ["\u2066", { isolate: true, reversed: false }],
  ["\u2067", { isolate: true, reversed: false }],
  ["\u2068", { isolate: true, reversed: false }],
]);
const PDF = "\u202C";
const PDI = "\u2069";

/**
 * Der Text mit seinen RLO-Spannen in gezeichneter Reihenfolge: „‹RLO›rebew sanoj“ als „jonas weber“.
 * Ein Stapel nach UAX #9 X1–X8: PDF schließt die innerste Einbettung, aber kein Isolat (X7), PDI das
 * innerste Isolat mit allem darin und ohne offenes Isolat nichts (X6a). Umgedreht wird jeder Lauf
 * von Zeichen, die innen unter einem RLO stehen; die Steuerzeichen fallen weg. Linear, den Text
 * wählt der Absender.
 */
const drawnOrder = (text: string): string => {
  const open: Embedding[] = [];
  let isolates = 0;
  const drawn: string[] = [];
  let run: string[] = [];
  const endRun = () => {
    if (!run.length) return;
    drawn.push(run.reverse().join(""));
    run = [];
  };
  for (const char of text) {
    const opens = OPENS.get(char);
    if (opens) {
      open.push(opens);
      if (opens.isolate) isolates++;
    } else if (char === PDF) {
      if (open.length && !open.at(-1)?.isolate) open.pop();
    } else if (char === PDI) {
      if (!isolates) continue;
      while (!open.pop()?.isolate);
      isolates--;
    } else if (open.at(-1)?.reversed) run.push(char);
    else {
      endRun();
      drawn.push(char);
    }
  }
  endRun();
  return drawn.join("");
};

/** Zeichen, die keine Buchstaben, Ziffern oder Akzente sind. */
const NOT_IN_WORD = /[^\p{L}\p{M}\p{N}]/gu;

/**
 * Ein Zeichen zwischen Wörtern, aus dem NFKC Buchstaben oder Ziffern macht (™ als „TM“, ㎡ als „m2“),
 * als Leerzeichen: Gezeichnet trennt es den Namen davor, nach NFKC klebte es an ihm.
 */
const breakWord = (char: string): string =>
  /[\p{L}\p{N}]/u.test(char.normalize("NFKC")) ? " " : char;

/**
 * Der Text, wie man ihn sieht: Zeichen in ihrer Grundform (NFKC: „＠“ als „@“), nach einem RLO in
 * gezeichneter Reihenfolge, Füllzeichen als Leerzeichen, andere unsichtbare Zeichen weg.
 */
const visibleText = (text: string): string =>
  drawnOrder(text.replace(NOT_IN_WORD, breakWord).normalize("NFKC"))
    .replace(BLANK_FILLER, " ")
    .replace(INVISIBLE, "");

/** Gängige Titel und Anreden, die am Anfang eines Namens nicht zählen („Dipl.-Ing.“ sind zwei Wörter). */
const TITLES = new Set(
  ["dr", "prof", "dipl", "ing", "herr", "frau", "mr", "mrs", "ms"].map((title) => skeleton(title)),
);

/**
 * Mehr Wörter hat kein Name einer Person; die Schreibweisen verdoppeln sich je Wort mit Umlaut,
 * und den Anzeigenamen wählt der Absender.
 */
const MAX_WORDS = 6;

/** Zusätze in Klammern („Jonas Weber (CEO)“, „[extern]“). */
const ADDITION = /\([^()]*\)|\[[^[\]]*\]/g;

/**
 * Die Schreibweisen eines Worts als Skeleton (lib/lookalike.ts), ohne Akzente: ein Umlaut als
 * Buchstabe mit e und als Buchstabe allein („müller“: „mueller“, „muller“), ß als ss. Umlaute erst
 * nach dem Skeleton (NFD): Auch ein ü aus einem Homoglyphen (ϋ) zählt.
 */
const spellings = (word: string): string[] => {
  const look = skeleton(word);
  const plain = (text: string) => text.replace(/ß/g, "ss").replace(/\p{M}/gu, "");
  return [
    ...new Set([
      plain(look.replace(/([aou])\u0308/g, "$1e")),
      plain(look.replace(/([aou])\u0308/g, "$1")),
    ]),
  ];
};

/** Die Schlüssel eines Namens ohne unsichtbare Zeichen (`nameKeys`), nur die aus mehr als einem Wort. */
const wordKeys = (text: string): string[] => {
  const words = text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    // Ein Wort braucht einen Buchstaben oder eine Ziffer; einzelne Akzente zählten sonst zu MAX_WORDS.
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  const first = words.findIndex((word) => !TITLES.has(skeleton(word)));
  const name = words.slice(first < 0 ? words.length : first);
  if (name.length > MAX_WORDS) return [];
  return name
    .reduce<string[][]>(
      (sofar, word) =>
        sofar.flatMap((key) => spellings(word).map((spelling) => [...key, spelling])),
      [[]],
    )
    .map((key) => key.filter(Boolean).sort().join(" "))
    .filter((key) => key.includes(" "));
};

/**
 * Ein Name als seine Wörter in allen Schreibweisen, damit Schreibweisen desselben Namens gleich
 * sind: Groß- und Kleinschreibung, Akzente, Umlaute (ü als ue und als u), Satzzeichen,
 * Reihenfolge („Weber, Jonas“), Homoglyphen, Zusätze in Klammern und Titel oder Anreden am Anfang
 * zählen nicht. Unsichtbare Zeichen (Default_Ignorable_Code_Point, etwa Zero-Width-Space oder
 * weiches Trennzeichen) fallen zuerst weg: Sie teilten sonst ein Wort, das die Liste ungeteilt zeigt.
 */
const nameKeys = (text: string): string[] => {
  const visible = visibleText(text);
  // Steht der Name selbst in Klammern („(Jonas Weber)“), sind sie nur Satzzeichen.
  return [...new Set([visible.replace(ADDITION, " "), visible].flatMap(wordKeys))];
};

/** Ob einer der Schlüssel (`nameKeys`) auch einer der anderen ist. */
const sharesKey = (keys: readonly string[], theirs: readonly string[]): boolean =>
  keys.some((key) => theirs.includes(key));

/**
 * Ob zwei Namen derselbe sind (`nameKeys`); ein Name aus einem Wort ist es nie („Max“), einer aus
 * mehr als sechs auch nicht.
 */
export const sameName = (a: string, b: string): boolean => sharesKey(nameKeys(a), nameKeys(b));

/** Was von einem Kollegen verglichen wird: Schlüssel des Namens (`nameKeys`), Skeleton der Adresse. */
type Known = { keys: readonly string[]; address: string };

/** Was von den Kollegen verglichen wird, je Liste (`known`). */
const KNOWN = new WeakMap<readonly Colleague[], readonly Known[]>();

/**
 * Schlüssel und Skeleton jedes Kollegen, einmal je Liste: Die Liste kommt gemerkt aus
 * `useColleagueNames`, geprüft wird aber jede fremde Zeile der Liste bei jedem Render.
 */
const known = (colleagues: readonly Colleague[]): readonly Known[] => {
  const cached = KNOWN.get(colleagues);
  if (cached) return cached;
  const all = colleagues.map((colleague) => ({
    keys: nameKeys(colleague.name),
    address: skeleton(colleague.email),
  }));
  KNOWN.set(colleagues, all);
  return all;
};

/** Was im Anzeigenamen Adressen trennt („jonas@firma.de“ <x@example.net>), als Gruppe für `split`. */
const BETWEEN_ADDRESSES = /([\s<>()[\]"',;:]+)/;

/**
 * Ob ein Stück zwischen den Trennzeichen eine Adresse ist: ein @ mit etwas davor und dahinter.
 * Je Stück statt eines Musters über den ganzen Namen: Das suchte von jeder Stelle aus nach dem @
 * und wüchse quadratisch mit dem Namen, den der Absender wählt.
 */
const isAddress = (part: string): boolean => /.@./s.test(part);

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
  const name = visibleText(from.name);
  const parts = name.split(BETWEEN_ADDRESSES);
  // Einmal, nicht je Kollege: Den Anzeigenamen wählt der Absender, er kann lang sein.
  const named = new Set(parts.filter(isAddress).map(skeleton));
  const keys = nameKeys(parts.map((part) => (isAddress(part) ? " " : part)).join(""));
  const theirs = known(colleagues);
  return colleagues.find((colleague, at) => {
    const their = theirs[at];
    return (
      !!their &&
      !sameAddress(colleague.email, from.email) &&
      (named.has(their.address) || sharesKey(keys, their.keys))
    );
  });
};
