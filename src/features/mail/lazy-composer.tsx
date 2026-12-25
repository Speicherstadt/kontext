/**
 * The composer, loaded when a mail is written: its editor (Tiptap and ProseMirror, about 1 MB)
 * is not needed to read mail, and on a phone that is most of the time.
 */
import { type ComponentProps, lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { readingOffline } from "@/lib/reading-offline";
import { m } from "@/paraglide/messages";
import { useCloseMail } from "./message-toolbar-actions";

const Loaded = lazy(() => import("./composer").then((module) => ({ default: module.Composer })));

/** Ohne Netz ließe sich weder ein Entwurf speichern noch senden: lieber gleich sagen. */
const NoComposer = () => {
  const close = useCloseMail();
  return (
    <div className="flex flex-col items-start gap-3 p-6 text-[14px]">
      <p className="m-0 font-medium">{m.offline_compose()}</p>
      <p className="m-0 text-muted">{m.offline_compose_hint()}</p>
      <Button onClick={() => void close()}>{m.common_close()}</Button>
    </div>
  );
};

export const Composer = (props: ComponentProps<typeof Loaded>) => {
  const reading = readingOffline.use();
  // Einmal offen bleibt er offen, mit allem, was schon geschrieben ist.
  const [open, setOpen] = useState(!reading);
  if (!open && !reading) setOpen(true);
  if (!open) return <NoComposer />;
  return (
    <Suspense fallback={<p className="m-0 p-6 text-[14px] text-muted">{m.common_loading()}</p>}>
      <Loaded {...props} />
    </Suspense>
  );
};
