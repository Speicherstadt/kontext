/**
 * Categories as the app shows them: the colours, which categories a mail has, and the list after
 * adding, changing or removing one, and the changes between two lists. Pure; what a category is: server/categories/categories.ts.
 */
import { m } from "@/paraglide/messages";
import {
  CATEGORY_COLORS,
  type Category,
  type CategoryColor,
  keywordFor,
} from "../../server/categories/categories";
import type { CategoryChanges } from "../../server/categories/changes";
import { lookup } from "./lookup";

export { CATEGORY_COLORS, type Category, type CategoryChanges, type CategoryColor };

/** From the palette in styles.css (`--hue-…`); full class names, so Tailwind finds them. */
export const COLOR_STYLES: Record<CategoryColor, { dot: string; chip: string }> = {
  red: { dot: "bg-hue-red", chip: "bg-hue-red/12 text-hue-red-ink" },
  orange: { dot: "bg-hue-orange", chip: "bg-hue-orange/12 text-hue-orange-ink" },
  yellow: { dot: "bg-hue-yellow", chip: "bg-hue-yellow/12 text-hue-yellow-ink" },
  green: { dot: "bg-hue-green", chip: "bg-hue-green/12 text-hue-green-ink" },
  teal: { dot: "bg-hue-teal", chip: "bg-hue-teal/12 text-hue-teal-ink" },
  blue: { dot: "bg-hue-blue", chip: "bg-hue-blue/12 text-hue-blue-ink" },
  violet: { dot: "bg-hue-violet", chip: "bg-hue-violet/12 text-hue-violet-ink" },
  gray: { dot: "bg-hue-gray", chip: "bg-hue-gray/12 text-hue-gray-ink" },
};

export const COLOR_NAMES: Record<CategoryColor, () => string> = {
  red: m.category_color_red,
  orange: m.category_color_orange,
  yellow: m.category_color_yellow,
  green: m.category_color_green,
  teal: m.category_color_teal,
  blue: m.category_color_blue,
  violet: m.category_color_violet,
  gray: m.category_color_gray,
};

/** The categories set on a mail, in the account's order; keywords without a category are left out. */
export const categoriesOn = (
  keywords: Record<string, boolean>,
  categories: Category[],
): Category[] => categories.filter((category) => lookup(keywords, category.keyword));

/** A new category at the end, with a keyword of its own and the next unused colour. */
export const addCategory = (categories: Category[], name: string): Category[] => {
  const used = new Set(categories.map((category) => category.color));
  const color = CATEGORY_COLORS.find((candidate) => !used.has(candidate)) ?? "gray";
  const keyword = keywordFor(
    name,
    categories.map((category) => category.keyword),
  );
  return [...categories, { keyword, name: name.trim(), color }];
};

/** A category renamed or recoloured; its keyword stays, so mails keep it. */
export const changeCategory = (
  categories: Category[],
  keyword: string,
  patch: Partial<Pick<Category, "name" | "color">>,
): Category[] =>
  categories.map((category) =>
    category.keyword === keyword ? { ...category, ...patch } : category,
  );

export const removeCategory = (categories: Category[], keyword: string): Category[] =>
  categories.filter((category) => category.keyword !== keyword);

/** Was sich von `before` (beim Öffnen des Dialogs) zu `after` geändert hat; nur das wird gespeichert. */
export const categoryChanges = (before: Category[], after: Category[]): CategoryChanges => {
  const kept = new Set(after.map(({ keyword }) => keyword));
  return {
    set: after.flatMap((category) => {
      const was = before.find(({ keyword }) => keyword === category.keyword);
      if (!was) return [category];
      const same = was.name === category.name && was.color === category.color;
      return same ? [] : [{ ...category, was: { name: was.name, color: was.color } }];
    }),
    removed: before.flatMap(({ keyword }) => (kept.has(keyword) ? [] : [keyword])),
  };
};

/** The search for a category, limited to its mailbox ("in:info@ kategorie:…"). */
export const categorySearch = (category: Category, mailbox: string | null): string =>
  [mailbox ? `in:${mailbox}` : "", `kategorie:"${category.name}"`].filter(Boolean).join(" ");
