/** Was der Dialog eines gemeinsamen Postfachs außer Namen und Zugriff einstellt. */
import { useState } from "react";
import { deadlineOf, type OpenDeadline } from "@/lib/open-deadline";
import { type SentCopy, sentCopyOf } from "@/lib/sent-copy";
import { useOpenDeadlines } from "@/mail-core/open-deadlines";
import { useSentCopies } from "@/mail-core/sent-copies";
import { OpenDeadlineField } from "./open-deadline-field";
import { SentCopyField } from "./sent-copy-field";

/** Die Felder und, was darin geändert ist; `mailboxId` ist leer, solange es das Postfach nicht gibt. */
export const useMailboxChoices = (mailboxId: string) => {
  const sentCopy = sentCopyOf(useSentCopies(), mailboxId);
  const openDeadline = deadlineOf(useOpenDeadlines(), mailboxId);
  const [chosen, setChosen] = useState<{ sentCopy?: SentCopy; openDeadline?: OpenDeadline }>({});
  const fields = (
    <>
      <SentCopyField
        value={chosen.sentCopy ?? sentCopy}
        onChange={(value) => setChosen({ ...chosen, sentCopy: value })}
      />
      <OpenDeadlineField
        value={chosen.openDeadline ?? openDeadline}
        onChange={(value) => setChosen({ ...chosen, openDeadline: value })}
      />
    </>
  );
  return { chosen, fields };
};
