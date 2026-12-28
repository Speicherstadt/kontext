/**
 * The categories of one mailbox: rename, recolour, remove, add. A removed category stays on the
 * mails as a keyword but is no longer shown; added again under its name, it comes back.
 */
import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { CHOSEN_COLOR, COLOR_DOT } from "@/components/ui/color-choice";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PopoverClose, PopoverContent, PopoverRoot, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import {
  addCategory,
  CATEGORY_COLORS,
  type Category,
  type CategoryColor,
  COLOR_NAMES,
  COLOR_STYLES,
  categoryChanges,
  changeCategory,
  removeCategory,
} from "@/lib/categories";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { useCategories, useSaveCategories } from "./queries";

const ColorPicker = ({
  name,
  color,
  onChange,
}: {
  name: string;
  color: CategoryColor;
  onChange: (color: CategoryColor) => void;
}) => (
  <PopoverRoot>
    <PopoverTrigger
      aria-label={m.categories_color({ name })}
      className="flex size-9 pointer-coarse:size-11 shrink-0 items-center justify-center rounded-lg border border-border hover:bg-hover"
    >
      <span className={cn("size-3.5", COLOR_DOT, COLOR_STYLES[color].dot)} />
    </PopoverTrigger>
    <PopoverContent
      align="start"
      sideOffset={6}
      // Mit der Tastatur geht es bei der gewählten Farbe los, nicht bei der ersten.
      onOpenAutoFocus={(event) => {
        const chosen = (event.currentTarget as HTMLElement).querySelector<HTMLElement>(
          '[aria-pressed="true"]',
        );
        if (!chosen) return;
        event.preventDefault();
        chosen.focus({ preventScroll: true });
      }}
      className="z-[60] grid grid-cols-4 gap-1 rounded-xl border border-border bg-bg p-2 shadow-lg"
    >
      {CATEGORY_COLORS.map((candidate) => (
        <PopoverClose
          key={candidate}
          aria-label={COLOR_NAMES[candidate]()}
          aria-pressed={candidate === color}
          onClick={() => onChange(candidate)}
          className={cn(
            "flex size-8 pointer-coarse:size-11 items-center justify-center rounded-lg hover:bg-hover",
            candidate === color && CHOSEN_COLOR,
          )}
        >
          <span className={cn("size-4", COLOR_DOT, COLOR_STYLES[candidate].dot)} />
        </PopoverClose>
      ))}
    </PopoverContent>
  </PopoverRoot>
);

export const CategoryDialog = ({
  accountId,
  mailbox,
  onClose,
}: {
  accountId: string;
  /** The mailbox's name for the title: an address, or the person's (mail-core/own-addresses.ts). */
  mailbox: string;
  onClose: () => void;
}) => {
  const toast = useToast();
  // Der Stand beim Öffnen: Gespeichert wird nur, was die Person daran ändert.
  const [opened] = useState(useCategories(accountId));
  const save = useSaveCategories(accountId);
  const [list, setList] = useState<Category[]>(opened);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setList((current) => addCategory(current, name));
    setName("");
  };

  const submit = async () => {
    try {
      const trimmed = list.map((category) => ({ ...category, name: category.name.trim() }));
      await save.mutateAsync(categoryChanges(opened, trimmed));
      toast.show(m.categories_saved());
      onClose();
    } catch (error) {
      setProblem(m.common_error({ message: (error as Error).message }));
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.categories_dialog_title({ mailbox })}
      description={m.categories_dialog_hint()}
    >
      {list.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {list.map((category) => (
            <li key={category.keyword} className="flex items-center gap-2">
              <ColorPicker
                name={category.name}
                color={category.color}
                onChange={(color) =>
                  setList((current) => changeCategory(current, category.keyword, { color }))
                }
              />
              <Input
                aria-label={m.categories_name({ name: category.name })}
                value={category.name}
                maxLength={40}
                onChange={(e) =>
                  setList((current) =>
                    changeCategory(current, category.keyword, { name: e.target.value }),
                  )
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={m.categories_remove({ name: category.name })}
                onClick={() => setList((current) => removeCategory(current, category.keyword))}
              >
                <Trash2 size={16} />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[13px] text-muted">{m.categories_none()}</p>
      )}
      <form onSubmit={add} className="flex gap-2">
        <Input
          aria-label={m.categories_new()}
          placeholder={m.categories_new_placeholder()}
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" disabled={!name.trim()}>
          <Plus size={16} /> {m.categories_add()}
        </Button>
      </form>
      {problem ? (
        <p role="alert" className="m-0 text-[13px] text-danger">
          {problem}
        </p>
      ) : null}
      <DialogActions className="border-t border-border pt-4">
        <Button variant="ghost" onClick={onClose}>
          {m.common_cancel()}
        </Button>
        <Button
          variant="primary"
          disabled={save.isPending || list.some((category) => !category.name.trim())}
          onClick={() => void submit()}
        >
          {m.contacts_save()}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
