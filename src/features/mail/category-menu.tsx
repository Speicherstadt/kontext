/** The categories for picked mails, in the selection bar and in the row's menu. */
import { Tag } from "lucide-react";
import { COLOR_DOT } from "@/components/ui/color-choice";
import {
  MenuCheckboxItem,
  MenuContent,
  MenuRoot,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@/components/ui/menu";
import { type Category, COLOR_STYLES } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { categoryState, type Picked } from "@/lib/selection";
import { m } from "@/paraglide/messages";
import { IconButton } from "./icon-button";
import type { SelectionActions } from "./selection-actions";

type Props = {
  accountId: string;
  /** The categories of the one mailbox the mails are in. */
  categories: Category[];
  picked: Picked[];
  a: SelectionActions;
};

/** Ticked where all or some of the picked mails have them. */
const CategoryChecks = ({ accountId, categories, picked, a }: Props) =>
  categories.map((category) => {
    const state = categoryState(picked, category);
    return (
      <MenuCheckboxItem
        key={category.keyword}
        checked={state === "all" ? true : state === "some" ? "indeterminate" : false}
        onCheckedChange={() => a.setCategory(accountId, category.keyword, state !== "all")}
      >
        <span
          aria-hidden="true"
          className={cn("size-2.5", COLOR_DOT, COLOR_STYLES[category.color].dot)}
        />
        {category.name}
      </MenuCheckboxItem>
    );
  });

export const CategoryMenu = (props: Props) => (
  <MenuRoot>
    <MenuTrigger asChild>
      <IconButton label={m.categories_menu()}>
        <Tag size={16} />
      </IconButton>
    </MenuTrigger>
    <MenuContent>
      <CategoryChecks {...props} />
    </MenuContent>
  </MenuRoot>
);

export const CategorySubmenu = (props: Props) => (
  <MenuSub>
    <MenuSubTrigger>
      <Tag size={16} /> {m.categories_menu()}
    </MenuSubTrigger>
    <MenuSubContent aria-label={m.categories_menu()}>
      <CategoryChecks {...props} />
    </MenuSubContent>
  </MenuSub>
);
