/** Eine Signatur mit Namen bearbeiten: eine eigene weitere oder eine Vorlage der Firma. */
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { StoredSignature } from "@/lib/signature-book";
import { SignatureInput } from "@/mail-core/signature/signature-input";
import { useSignature } from "@/mail-core/signature/use-signature";
import { signatureError } from "@/mail-core/signature/use-signatures";
import { m } from "@/paraglide/messages";

type Props = {
  start: StoredSignature;
  label: string;
  /** Die Vorschau mit Beispielen statt der Platzhalter. */
  filled?: (html: string) => string;
  /** false: noch nicht gespeichert, und der Grund ist schon gesagt. */
  onSave: (signature: StoredSignature) => Promise<unknown>;
  onCancel: () => void;
};

export const SignatureForm = ({ start, label, filled, onSave, onCancel }: Props) => {
  const toast = useToast();
  const [name, setName] = useState(start.name);
  const [busy, setBusy] = useState(false);
  const signature = useSignature(start.html, label);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const finished = await signature.finish();
    if (!finished) return;
    if (!finished.html.trim()) {
      toast.show(m.signatures_empty(), "error");
      return;
    }
    setBusy(true);
    try {
      const saved = await onSave({ ...start, ...finished, name: name.trim() });
      if (saved === false) setBusy(false);
      else toast.show(m.signatures_saved());
    } catch (error) {
      toast.show(signatureError(error), "error");
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(event) => void submit(event)}
      aria-label={start.name || m.signatures_new()}
      className="flex flex-col gap-3 rounded-xl border border-border p-3"
    >
      <Label>
        {m.signatures_name()}
        <Input
          value={name}
          maxLength={120}
          required
          placeholder={m.signatures_name_example()}
          onChange={(event) => setName(event.target.value)}
          autoFocus
        />
      </Label>
      <SignatureInput signature={signature} filled={filled} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          {m.common_cancel()}
        </Button>
        <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
          {m.contacts_save()}
        </Button>
      </div>
    </form>
  );
};
