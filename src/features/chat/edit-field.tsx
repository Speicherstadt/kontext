/** Changing one's message in place: Enter saves, Escape leaves it as it was (message-run.tsx). */
import { type KeyboardEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { keptMentions, type Message, type Person } from "@/lib/chat";
import { m } from "@/paraglide/messages";

export const EditField = ({
  message,
  people,
  onSave,
  onCancel,
}: {
  message: Message;
  people: Person[];
  onSave: (text: string, mentions: string[]) => void;
  onCancel: () => void;
}) => {
  const [text, setText] = useState(message.text);
  const save = () => {
    const value = text.trim();
    if (!value) return;
    if (value === message.text) return onCancel();
    const mentioned = people.filter((person) => message.mentions.includes(person.id));
    onSave(value, keptMentions(value, mentioned));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      save();
    }
  };
  return (
    <div className="flex w-full max-w-[640px] flex-col gap-1.5">
      <textarea
        aria-label={m.chat_edit_message()}
        value={text}
        autoFocus
        onFocus={(event) => event.currentTarget.setSelectionRange(text.length, text.length)}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        className="field-sizing-content min-h-11 w-full resize-none rounded-xl border border-border bg-bg px-3 py-2 text-[16px] text-fg focus:border-muted md:text-[14px]"
      />
      <div className="flex justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {m.common_cancel()}
        </Button>
        <Button variant="primary" size="sm" disabled={!text.trim()} onClick={save}>
          {m.chat_save()}
        </Button>
      </div>
    </div>
  );
};
