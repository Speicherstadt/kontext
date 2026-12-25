/** Signaturen mit Namen: anlegen, bearbeiten, duplizieren, löschen. Für die eigenen und die der Firma. */
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { StoredSignature } from "@/lib/signature-book";
import { SignatureForm } from "@/mail-core/signature/signature-form";
import { m } from "@/paraglide/messages";

type Props = {
  label: string;
  signatures: StoredSignature[];
  /** Kurz, wofür sie Standard ist. */
  note?: (signature: StoredSignature) => string;
  addLabel: string;
  /** Steht nicht in der Liste, kann aber der Anfang einer neuen sein. */
  copyable?: StoredSignature;
  /** Der Anfang einer neuen, auch der einer Kopie. */
  fresh: (from?: StoredSignature) => StoredSignature;
  filled?: (html: string) => string;
  onSave: (signature: StoredSignature) => Promise<unknown>;
  /** Fehlt, wenn die letzte bleiben muss. */
  onDelete?: (signature: StoredSignature) => void;
};

type RowProps = {
  signature: StoredSignature;
  note?: string;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete?: () => void;
};

const preview = (text: string) => text.replace(/\s+/g, " ").trim();

const Row = ({ signature, note, onEdit, onDuplicate, onDelete }: RowProps) => {
  const { name } = signature;
  return (
    <li className="flex items-start gap-2 rounded-xl border border-border py-2.5 pr-2 pl-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[14px] font-medium">{name}</span>
        {note ? <span className="text-[12px] text-muted">{note}</span> : null}
        <span className="truncate text-[13px] text-muted">{preview(signature.text)}</span>
      </div>
      <Button
        variant="ghost"
        size="iconSm"
        aria-label={m.signatures_edit({ name })}
        onClick={onEdit}
      >
        <Pencil size={16} />
      </Button>
      <Button
        variant="ghost"
        size="iconSm"
        aria-label={m.signatures_duplicate({ name })}
        onClick={onDuplicate}
      >
        <Copy size={16} />
      </Button>
      {onDelete ? (
        <Button
          variant="ghost"
          size="iconSm"
          aria-label={m.signatures_delete({ name })}
          onClick={onDelete}
        >
          <Trash2 size={16} />
        </Button>
      ) : null}
    </li>
  );
};

export const SignatureList = (props: Props) => {
  const { label, signatures, note, addLabel, copyable, fresh, filled, onSave, onDelete } = props;
  // Was gerade offen ist, wie es beim Öffnen war; ein anderes Gerät nimmt den Text nicht weg.
  const [open, setOpen] = useState<StoredSignature | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  const isNew = open !== null && !signatures.some(({ id }) => id === open.id);
  const close = () => {
    setOpen(null);
    // Das Formular ist weg, und mit ihm der Fokus.
    requestAnimationFrame(() => add.current?.focus());
  };
  const form = open ? (
    <SignatureForm
      key={open.id}
      start={open}
      label={m.signatures_content()}
      filled={filled}
      onSave={async (signature) => {
        await onSave(signature);
        close();
      }}
      onCancel={close}
    />
  ) : null;
  return (
    <>
      {signatures.length ? (
        <ul aria-label={label} className="m-0 flex list-none flex-col gap-2 p-0">
          {signatures.map((signature) =>
            signature.id === open?.id ? (
              <li key={signature.id}>{form}</li>
            ) : (
              <Row
                key={signature.id}
                signature={signature}
                note={note?.(signature)}
                onEdit={() => setOpen(signature)}
                onDuplicate={() => setOpen(fresh(signature))}
                onDelete={onDelete && (() => onDelete(signature))}
              />
            ),
          )}
        </ul>
      ) : null}
      {isNew ? form : null}
      {/* Ein zweites Formular nähme dem ersten, was darin steht. */}
      <div className="flex flex-wrap gap-2">
        <Button ref={add} disabled={open !== null} onClick={() => setOpen(fresh())}>
          <Plus size={16} />
          {addLabel}
        </Button>
        {copyable ? (
          <Button
            variant="ghost"
            disabled={open !== null}
            onClick={() => setOpen(fresh(copyable))}
            className="min-w-0 max-w-full"
          >
            <Copy size={16} />
            <span className="truncate">{m.signatures_duplicate({ name: copyable.name })}</span>
          </Button>
        ) : null}
      </div>
    </>
  );
};
