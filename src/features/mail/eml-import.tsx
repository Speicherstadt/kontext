/**
 * "E-Mails importieren (.eml, .mbox)": mails saved as files go into a folder, picked with the
 * button above the list or dropped onto the list or a folder in the sidebar (mail-drag.ts). An
 * .mbox (Thunderbird, Apple Mail, Google Takeout) is read piece by piece in the browser, so a file
 * of several GB works while the tab stays open. Outlook's .msg is named as not supported.
 */
import { useQueryClient } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { useClient } from "@/auth/auth";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import type { JmapClient } from "@/jmap/client";
import {
  type EmlFailure,
  type EmlFile,
  type EmlOutcome,
  importEmlFiles,
  importMbox,
} from "@/jmap/eml-import";
import type { Mailbox } from "@/jmap/types";
import { acceptsImport, checkFile, type FileProblem, receivedAtOf } from "@/lib/eml-import";
import { m } from "@/paraglide/messages";

/** The Date header sits in the first lines; more is not read in the browser. */
const HEAD_BYTES = 64 * 1024;
/** A long failure list is cut; the toast would fill the screen. */
const LISTED = 10;
/** A large .mbox takes a while; every so many mails the toast says how far it is. */
const PROGRESS_EVERY = 500;

const PROBLEM_TEXT: Record<FileProblem, () => string> = {
  msg: m.mail_import_problem_msg,
  type: m.mail_import_problem_type,
  empty: m.mail_import_problem_empty,
};

/** The .eml files that can go, with their received time, the .mbox files, and the refused. */
const prepare = async (files: File[]) => {
  const ready: EmlFile[] = [];
  const mboxes: File[] = [];
  const refused: EmlFailure[] = [];
  const now = new Date();
  for (const file of files) {
    const check = checkFile(file);
    if (!check.ok) {
      refused.push({ name: file.name, reason: PROBLEM_TEXT[check.problem]() });
    } else if (check.kind === "mbox") {
      mboxes.push(file);
    } else {
      const head = await file.slice(0, HEAD_BYTES).text();
      ready.push({ name: file.name, data: file, receivedAt: receivedAtOf(head, now) });
    }
  }
  return { ready, mboxes, refused };
};

const failureList = (failed: EmlFailure[]) => {
  const list = failed.slice(0, LISTED).map((item) => `${item.name} (${item.reason})`);
  return [...list, ...(failed.length > LISTED ? [`… +${failed.length - LISTED}`] : [])].join(", ");
};

export type ImportTarget = { accountId: string; mailboxId: string };

/**
 * Importiert erst die .eml-Dateien, dann eine .mbox nach der anderen; `progress` hört die Zahl
 * über alle hinweg. Die Kette ist so lang wie die Zahl der gewählten .mbox-Dateien.
 */
const importAll = async (
  client: JmapClient,
  { accountId, mailboxId }: ImportTarget,
  ready: EmlFile[],
  mboxes: File[],
  progress: (count: number) => void,
): Promise<EmlOutcome> => {
  // Die Fehler je Datei wachsen mit push und werden am Ende einmal flach: Die ganze Liste je Datei
  // zu kopieren wäre bei vielen .mbox-Dateien quadratisch.
  const { imported, failed } = await mboxes.reduce(
    async (before, file) => {
      const sofar = await before;
      const box = await importMbox(client, accountId, mailboxId, file, (count) =>
        progress(sofar.imported + count),
      );
      const empty = box.found
        ? []
        : [{ name: file.name, reason: m.mail_import_problem_no_mails() }];
      sofar.failed.push(box.failed, empty);
      return { imported: sofar.imported + box.imported, failed: sofar.failed };
    },
    importEmlFiles(client, accountId, mailboxId, ready).then((eml) => ({
      imported: eml.imported,
      failed: [eml.failed],
    })),
  );
  return { imported, failed: failed.flat() };
};

/** Imports files into a folder and says how many went in and which did not, and why. */
export const useEmlImport = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  const toast = useToast();

  /** Das Ergebnis, oder null nach einem Abbruch (dann schon gemeldet). */
  const run = async (
    target: ImportTarget,
    ready: EmlFile[],
    mboxes: File[],
    progress: (count: number) => void,
  ): Promise<EmlOutcome | null> => {
    toast.show(m.mail_import_running());
    try {
      return await importAll(client, target, ready, mboxes, progress);
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
      return null;
    } finally {
      await queryClient.invalidateQueries({ queryKey: [target.accountId] });
    }
  };

  return async (target: ImportTarget, files: File[]) => {
    if (!files.length) return;
    const { ready, mboxes, refused } = await prepare(files);
    // let: Zustand über die Rückrufe von importMbox hinweg; bei welcher Zahl zuletzt gemeldet
    // wurde.
    let shown = 0;
    const progress = (count: number) => {
      if (count - shown < PROGRESS_EVERY) return;
      shown = count;
      toast.show(m.mail_import_progress({ count }));
    };
    const outcome =
      ready.length || mboxes.length
        ? await run(target, ready, mboxes, progress)
        : { imported: 0, failed: [] };
    if (!outcome) return;
    const { imported } = outcome;
    const failed = [...refused, ...outcome.failed];
    if (imported) {
      toast.show(
        imported === 1 ? m.mail_import_done_one() : m.mail_import_done({ count: imported }),
      );
    }
    if (failed.length) {
      toast.show(m.mail_import_failed({ list: failureList(failed) }), "error", {
        duration: 12_000,
      });
    }
  };
};

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

/** Props that let files be dropped onto an element; `data-drop-over` while they are over it. */
export const useFileDrop = (onFiles: ((files: File[]) => void) | undefined) => {
  const [over, setOver] = useState(false);
  if (!onFiles) return {};
  return {
    "data-drop-over": over ? "" : undefined,
    onDragOver: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setOver(true);
    },
    onDragLeave: (event: DragEvent) => {
      // Moving over a row inside still counts as over the list.
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (event: DragEvent) => {
      setOver(false);
      if (!hasFiles(event)) return;
      event.preventDefault();
      onFiles([...event.dataTransfer.files]);
    },
  };
};

/** The button above a folder's list; nothing for folders that take no imports. */
export const EmlImportButton = ({
  accountId,
  mailbox,
}: {
  accountId: string;
  mailbox: Mailbox;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const run = useEmlImport();
  if (!acceptsImport(mailbox)) return null;
  return (
    <>
      <Tooltip label={m.mail_import_eml()}>
        <button
          type="button"
          aria-label={m.mail_import_eml()}
          onClick={() => input.current?.click()}
          className="tap-area flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
        >
          <FileUp size={16} aria-hidden="true" />
        </button>
      </Tooltip>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label={m.mail_import_eml()}
        accept=".eml,message/rfc822,.mbox,application/mbox"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          void run({ accountId, mailboxId: mailbox.id }, files);
        }}
      />
    </>
  );
};
