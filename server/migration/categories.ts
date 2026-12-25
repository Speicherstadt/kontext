/**
 * Categories from the old mailbox: Outlook's categories (Microsoft Graph `categories`, colours from
 * `masterCategories`) and Thunderbird's tags (IMAP keywords like `$label1`). On import they become
 * the account's categories (categories/categories.ts); one missing there is added with its colour,
 * as long as there is room.
 * Outlook data files (PST) carry none: readpst writes categories only for contacts and
 * appointments (`write_extra_categories`, src/readpst.c in libpst 0.6.76). Pure functions.
 */

import { lookup } from "@/lib/lookup";
import {
  CATEGORY_COLORS,
  type Category,
  type CategoryColor,
  keywordFor,
  MAX_CATEGORIES,
  plainName,
} from "../categories/categories";

export type SourceCategory = { name: string; color?: CategoryColor };

/** Outlook's 25 colours ("preset0" red … "preset24" dark cranberry) on the app's eight. */
const OUTLOOK_PRESETS: CategoryColor[] = [
  "red", // 0 red
  "orange", // 1 orange
  "orange", // 2 brown
  "yellow", // 3 yellow
  "green", // 4 green
  "teal", // 5 teal
  "green", // 6 olive
  "blue", // 7 blue
  "violet", // 8 purple
  "red", // 9 cranberry
  "gray", // 10 steel
  "gray", // 11 dark steel
  "gray", // 12 gray
  "gray", // 13 dark gray
  "gray", // 14 black
  "red", // 15 dark red
  "orange", // 16 dark orange
  "orange", // 17 dark brown
  "yellow", // 18 dark yellow
  "green", // 19 dark green
  "teal", // 20 dark teal
  "green", // 21 dark olive
  "blue", // 22 dark blue
  "violet", // 23 dark purple
  "red", // 24 dark cranberry
];

export const outlookColor = (preset: string | undefined): CategoryColor | undefined => {
  const index = preset?.match(/^preset(\d+)$/)?.[1];
  return index === undefined ? undefined : OUTLOOK_PRESETS[Number(index)];
};

/** Thunderbird's five standard tags, as it names them in German. */
const THUNDERBIRD: Record<string, SourceCategory> = {
  $label1: { name: "Wichtig", color: "red" },
  $label2: { name: "Arbeit", color: "orange" },
  $label3: { name: "Persönlich", color: "green" },
  $label4: { name: "Zu erledigen", color: "blue" },
  $label5: { name: "Später", color: "violet" },
};

/** Keywords that are no tag a person set: spam training, receipts, server marks. */
const NOT_A_TAG = new Set(["junk", "nonjunk", "notjunk", "forwarded", "mdnsent"]);

/** The tags among a mail's IMAP flags: Thunderbird's own and plain keywords people made. */
export const imapCategories = (flags: Iterable<string>): SourceCategory[] =>
  [...flags].flatMap((flag) => {
    const known = lookup(THUNDERBIRD, flag.toLowerCase());
    if (known) return [known];
    if (/^[\\$]/.test(flag) || NOT_A_TAG.has(flag.toLowerCase())) return [];
    return [{ name: flag }];
  });

/** Der Name, wie ihn eine Kategorie tragen kann: höchstens 40 Zeichen, ohne Leerraum am Rand. */
export const categoryName = (name: string) => name.trim().slice(0, 40).trim();

/**
 * Eine Kategorie, die dem Konto fehlt: ein Schlüsselwort, das noch keine hat, und die erste freie
 * Farbe.
 */
const newCategory = (
  categories: Category[],
  name: string,
  color: CategoryColor | undefined,
): Category => {
  const used = new Set(categories.map((category) => category.color));
  return {
    keyword: keywordFor(
      name,
      categories.map((category) => category.keyword),
    ),
    name,
    color: color ?? CATEGORY_COLORS.find((candidate) => !used.has(candidate)) ?? "gray",
  };
};

/**
 * The account's categories with the wanted ones added where missing (found by name, without
 * regard to case), and each wanted name's keyword. `leftOut`: die Namen, für die kein Platz mehr
 * war. Auch sie haben ein Schlüsselwort, damit eine später angelegte Kategorie dieses Namens an den
 * Mails erscheint; nur ohne einfache Buchstaben nicht, sonst hießen sie alle gleich.
 */
export const resolveCategories = (
  existing: Category[],
  wanted: SourceCategory[],
): { categories: Category[]; keywords: Map<string, string>; leftOut: string[] } => {
  const categories = [...existing];
  const leftOut = new Map<string, string>();
  const keywords = new Map<string, string>();
  for (const { name, color } of wanted) {
    const clean = categoryName(name);
    const key = clean.toLowerCase();
    if (!clean || keywords.has(key) || leftOut.has(key)) continue;
    const found = categories.find((category) => category.name.toLowerCase() === key);
    const category = found ?? newCategory(categories, clean, color);
    const fits = found !== undefined || categories.length < MAX_CATEGORIES;
    if (!fits) leftOut.set(key, clean);
    else if (!found) categories.push(category);
    if (fits || plainName(clean)) keywords.set(key, category.keyword);
  }
  return { categories, keywords, leftOut: [...leftOut.values()] };
};
