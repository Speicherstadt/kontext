/** The draft's part of the composer's action bar: saving it, and when that last happened by itself. */
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";

/** "Als Entwurf speichern": only the icon where the name does not fit. */
export const SaveDraftButton = ({ onSaveDraft }: { onSaveDraft: () => void }) => (
  <Button
    variant="ghost"
    size="sm"
    aria-label={m.mail_save_draft()}
    title={m.mail_save_draft()}
    tooltipSide="top"
    className="hidden size-9 px-0 @[35rem]:inline-flex @[37rem]:w-auto @[37rem]:px-3"
    onClick={onSaveDraft}
  >
    <Save size={16} className="@[37rem]:hidden" />
    <span className="hidden @[37rem]:inline">{m.mail_save_draft()}</span>
  </Button>
);

/**
 * Takes the room that is left and shows only where it fits whole: beside the full-height strut a note
 * that is too wide wraps into the next line, which is cut off.
 */
export const AutosaveNote = ({ savedAt }: { savedAt: Date | null }) => (
  <div className="flex h-5 min-w-0 flex-1 flex-wrap justify-end overflow-hidden">
    <span className="h-5 w-0" />
    {savedAt ? (
      <span role="status" className="shrink-0 whitespace-nowrap text-[12px] text-muted leading-5">
        {m.mail_draft_autosaved({
          time: savedAt.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" }),
        })}
      </span>
    ) : null}
  </div>
);
