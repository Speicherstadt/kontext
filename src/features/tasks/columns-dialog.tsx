/**
 * A board's columns: rename, add in between, change the order, remove. "Offen" stays first and
 * "Erledigt" last; tasks of a removed column go back to "Offen". Also the order of the cards in
 * them: as dragged, or by priority and then due date.
 */
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { useHint } from "@/components/ui/field";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { type BoardColumn, type BoardSort, columnLabel, newColumnId } from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import { useColumns, useSetSort, useSort, useTaskActions } from "./queries";

const MAX_COLUMNS = 10;

/** A new column takes its id from the name it got. */
const withNamedIds = (columns: BoardColumn[], current: BoardColumn[]) => {
  const taken: string[] = [];
  return columns.map((column) => {
    if (!column.id.startsWith("c-") || current.some((c) => c.id === column.id)) {
      taken.push(column.id);
      return column;
    }
    const id = newColumnId(column.name, [...taken, ...columns.map((c) => c.id)]);
    taken.push(id);
    return { ...column, id };
  });
};

/** Die Reihenfolge der Karten, mit einem Satz dazu, was „Nach Priorität“ fürs Ziehen heißt. */
const SortField = ({
  sort,
  onChange,
}: {
  sort: BoardSort;
  onChange: (sort: BoardSort) => void;
}) => {
  const hint = useHint(sort === "priority" ? m.tasks_sort_priority_hint() : undefined);
  return (
    <>
      <Label>
        {m.tasks_sort()}
        <Select
          aria-describedby={hint.describedBy}
          value={sort}
          onValueChange={(value) => onChange(value as BoardSort)}
          options={[
            { value: "manual", label: m.tasks_sort_manual() },
            { value: "priority", label: m.tasks_sort_priority() },
          ]}
        />
      </Label>
      {hint.hint}
    </>
  );
};

export const ColumnsDialog = ({
  boardId,
  title,
  onClose,
}: {
  /** The board's key: an account id, or a project id. */
  boardId: string;
  title: string;
  onClose: () => void;
}) => {
  const toast = useToast();
  const actions = useTaskActions();
  const saveSort = useSetSort();
  const current = useColumns(boardId);
  const [columns, setColumns] = useState<BoardColumn[]>(current);
  const currentSort = useSort(boardId);
  const [sort, setSort] = useState<BoardSort>(currentSort);
  const [busy, setBusy] = useState(false);
  const fixed = (column: BoardColumn) => column.id === "open" || column.id === "done";

  const rename = (id: string, name: string) =>
    setColumns((list) => list.map((column) => (column.id === id ? { ...column, name } : column)));
  const move = (index: number, by: -1 | 1) =>
    setColumns((list) => {
      const next = [...list];
      [next[index], next[index + by]] = [next[index + by]!, next[index]!];
      return next;
    });
  const add = () =>
    setColumns((list) => {
      const name = m.tasks_column_new();
      const column = {
        id: newColumnId(
          name,
          list.map((c) => c.id),
        ),
        name,
      };
      return [...list.slice(0, -1), column, list.at(-1)!];
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const named = withNamedIds(columns, current);
    setBusy(true);
    try {
      await actions.setColumns(boardId, named);
      if (sort !== currentSort) await saveSort(boardId, sort);
      toast.show(m.tasks_columns_saved());
      onClose();
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    } finally {
      setBusy(false);
    }
  };

  const movable = (index: number) => index > 0 && index < columns.length - 1;

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.tasks_columns_title({ board: title })}
      description={m.tasks_columns_hint()}
    >
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {columns.map((column, index) => (
            <li key={column.id} className="flex items-center gap-1.5">
              <Input
                aria-label={m.tasks_column_name({ number: index + 1 })}
                value={column.name}
                placeholder={columnLabel({ ...column, name: "" })}
                required={column.id.startsWith("c-")}
                maxLength={40}
                onChange={(event) => rename(column.id, event.target.value)}
                className="flex-1"
              />
              <Button
                variant="ghost"
                size="iconSm"
                aria-label={m.tasks_column_up({ name: columnLabel(column) })}
                disabled={!movable(index) || index === 1}
                onClick={() => move(index, -1)}
              >
                <ArrowUp size={16} />
              </Button>
              <Button
                variant="ghost"
                size="iconSm"
                aria-label={m.tasks_column_down({ name: columnLabel(column) })}
                disabled={!movable(index) || index === columns.length - 2}
                onClick={() => move(index, 1)}
              >
                <ArrowDown size={16} />
              </Button>
              <Button
                variant="ghost"
                size="iconSm"
                aria-label={m.tasks_column_remove({ name: columnLabel(column) })}
                disabled={fixed(column)}
                onClick={() => setColumns((list) => list.filter((c) => c.id !== column.id))}
              >
                <Trash2 size={16} />
              </Button>
            </li>
          ))}
        </ol>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={columns.length >= MAX_COLUMNS}
          onClick={add}
        >
          <Plus size={14} /> {m.tasks_column_add()}
        </Button>
        <SortField sort={sort} onChange={setSort} />
        <DialogActions>
          <Button variant="ghost" onClick={onClose}>
            {m.common_cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {m.company_save()}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};
