import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { PhoneCall } from "@/lib/phone";
import { m } from "@/paraglide/messages";
import { savePhoneNote } from "./queries";

export const PhoneNote = ({
  call,
  explicitSave = false,
}: {
  call: PhoneCall;
  explicitSave?: boolean;
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = draft !== null && draft !== call.note;
  const save = async () => {
    if (!changed || busy) return;
    setBusy(true);
    try {
      await savePhoneNote(queryClient, call.id, draft);
      setDraft((current) => (current === draft ? null : current));
      toast.show(m.phone_note_saved());
    } catch (error) {
      toast.show(m.phone_failed({ message: (error as Error).message }), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={explicitSave ? "flex flex-col gap-2" : "flex flex-col"}>
      <textarea
        aria-label={m.phone_note()}
        placeholder={m.phone_note_placeholder()}
        value={draft ?? call.note}
        maxLength={2000}
        rows={explicitSave ? 2 : 1}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={explicitSave ? undefined : () => void save()}
        onKeyDown={(event) => {
          if (!explicitSave && event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className={
          explicitSave
            ? "w-full rounded-md border border-border bg-bg px-2 py-1 text-[13px]"
            : "-mx-[5px] field-sizing-content resize-none rounded-md border border-transparent bg-transparent px-1 py-0.5 pointer-coarse:py-2.5 text-[13px] text-muted outline-none hover:border-border focus:border-muted focus:text-fg"
        }
      />
      {explicitSave ? (
        <Button
          size="sm"
          className="self-end"
          disabled={!changed || busy}
          onClick={() => void save()}
        >
          {m.phone_save_note()}
        </Button>
      ) : null}
    </div>
  );
};
