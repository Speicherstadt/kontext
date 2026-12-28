/** The categories of a mail as small coloured chips; in the list only the first few. */
import { COLOR_DOT } from "@/components/ui/color-choice";
import { type Category, COLOR_STYLES } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";

export const CategoryChip = ({
  category,
  className,
}: {
  category: Category;
  className?: string;
}) => (
  <span
    className={cn(
      // Wird die Zeile zu voll, kürzt sich der Name mit „…“, statt dass die Zeile den Chip mitten
      // im Wort abschneidet; Punkt und ein Buchstabe bleiben.
      "inline-flex h-[18px] min-w-9 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium",
      COLOR_STYLES[category.color].chip,
      className,
    )}
  >
    <span
      aria-hidden="true"
      className={cn("size-1.5 shrink-0", COLOR_DOT, COLOR_STYLES[category.color].dot)}
    />
    <span className="truncate">{category.name}</span>
  </span>
);

export const CategoryChips = ({ categories, max }: { categories: Category[]; max?: number }) => {
  if (!categories.length) return null;
  const shown = max ? categories.slice(0, max) : categories;
  const hidden = categories.length - shown.length;
  return (
    <span className="contents">
      {shown.map((category) => (
        <CategoryChip key={category.keyword} category={category} />
      ))}
      {hidden > 0 ? (
        <span
          title={categories
            .slice(shown.length)
            .map((category) => category.name)
            .join(", ")}
          className="shrink-0 text-[11px] text-muted"
        >
          {m.categories_more({ count: hidden })}
        </span>
      ) : null}
    </span>
  );
};
