/**
 * „Ordner anlegen“ (das „+“ an der Kopfzeile eines Postfachs, mail-sidebar.tsx): Name und
 * Elternordner. Angeboten wird nur, was das Postfach erlaubt (`newFolderPlaces`, lib/mailboxes.ts).
 */
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { type NewFolderPlaces, newFolderParent } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { ParentSelect } from "./folder-menu";
import { useCreateMailbox } from "./queries";

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
  title: string;
  places: NewFolderPlaces;
  /** Der offene Ordner; vorausgewählt nur, wenn er selbst Unterordner aufnimmt. */
  defaultParentId: string | null;
};

export const NewFolderDialog = ({
  open,
  onOpenChange,
  accountId,
  title,
  places,
  defaultParentId,
}: DialogProps) => {
  const [name, setName] = useState("");
  const initialParent = newFolderParent(places, defaultParentId);
  const [parentId, setParentId] = useState<string>(initialParent);
  const create = useCreateMailbox(accountId);
  const toast = useToast();
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      await create.mutateAsync({ name: name.trim(), parentId: parentId || null });
      setName("");
      onOpenChange(false);
      void navigate({ to: ".", search: (prev) => ({ ...prev, folders: undefined }) });
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setParentId(initialParent);
        onOpenChange(next);
      }}
      title={title}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Label>
          {m.mail_new_folder_name()}
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} required />
        </Label>
        {places.parents.length > 0 ? (
          <ParentSelect
            value={parentId}
            onValueChange={setParentId}
            options={places.parents}
            topLevel={places.topLevel}
          />
        ) : null}
        <DialogActions>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m.contacts_cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            {m.mail_new_folder()}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};
