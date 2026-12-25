/** The mail as it goes out, and its files: uploaded, or kept in the browser for an encrypted mail. */
import type { QueryClient } from "@tanstack/react-query";
import type { Editor } from "@tiptap/react";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { JmapClient } from "@/jmap/client";
import type { Identity } from "@/jmap/types";
import { sharedSenderName } from "@/lib/compose";
import { withSavedBlob } from "@/lib/draft-blobs";
import { formatSize } from "@/lib/format";
import { fitsEncrypted, HELD_LIMIT } from "@/lib/held-files";
import { htmlToText, unspacedParagraphs } from "@/lib/html";
import { draftSwap } from "@/lib/send-route";
import { m } from "@/paraglide/messages";
import type { ComposePrefill } from "./composer";
import type { useComposerImages } from "./composer-images";
import type { ComposerState } from "./composer-state";
import { removeDraft } from "./draft-place";
import { inTurn } from "./draft-queue";
import type { HeldFiles } from "./use-held-files";

type Pictures = ReturnType<typeof useComposerImages>;

export type OutgoingInput = {
  state: ComposerState;
  editor: Editor | null;
  pics: Pictures;
  sendAccountId: string;
  ownId: string | undefined;
  identity: Identity | undefined;
  myName: string;
  autocrypt: string | null;
};

/** The mail from the form; a draft keeps its pictures as they are (composer-images.ts). */
export const outgoingMail = (input: OutgoingInput, { draft = false } = {}) => {
  const { state, identity } = input;
  const { html, images } = input.pics.outgoing(unspacedParagraphs(input.editor?.getHTML() ?? ""), {
    draft,
  });
  return {
    accountId: input.sendAccountId,
    identity:
      input.sendAccountId === input.ownId
        ? identity!
        : { ...identity!, name: sharedSenderName(input.myName, identity!.name) },
    to: state.to,
    cc: state.cc,
    bcc: state.bcc,
    replyTo: state.replyTo,
    subject: state.subject.trim(),
    html,
    text: htmlToText(html),
    attachments: state.attachments,
    images,
    inReplyTo: state.threading.inReplyTo,
    references: state.threading.references,
    draftId: draftSwap(state.savedDraft.current, input.sendAccountId).replaces,
    requestReceipt: state.receipt,
    requestDelivery: state.delivery,
    autocrypt: input.autocrypt,
  };
};

export type OutgoingMail = ReturnType<typeof outgoingMail>;

/**
 * The mail to send. A send waits for the save under way, which gives the files new blobs and takes
 * the old ones with the draft it replaces: so the files as of the last render, not of the click.
 */
export const useOutgoing = (input: OutgoingInput) => {
  const latest = useRef(input);
  latest.current = input;
  return () => {
    const { state, pics } = latest.current;
    return outgoingMail({
      ...input,
      state: { ...input.state, attachments: state.attachments },
      pics,
    });
  };
};

type FilesInput = {
  state: ComposerState;
  pics: Pictures;
  held: HeldFiles;
  client: JmapClient;
  queryClient: QueryClient;
  onError: (message: string) => void;
};

/** Placing, releasing and encrypting the files of the mail. */
export const useComposerFiles = ({
  state,
  pics,
  held,
  client,
  queryClient,
  onError,
}: FilesInput) => {
  const filesNow = [...state.attachments, ...pics.images];
  // As of the last render: what waited its turn (draft-queue.ts) needs the blobs of then.
  const latestFiles = useRef(filesNow);
  latestFiles.current = filesNow;

  /**
   * A new file: uploaded, or kept in the browser for an encrypted mail (within its limit).
   * `alongside`: the sizes of the files placed before it from the same choice, which this
   * render's attachments do not show yet.
   */
  const place = (file: File, alongside: number[] = []) => {
    const sizes = [...[...filesNow, file].map((each) => each.size), ...alongside];
    if (state.confidential.current && !fitsEncrypted(sizes)) {
      throw new Error(m.mail_encrypted_too_large({ size: formatSize(HELD_LIMIT) }));
    }
    return held.place(file, state.confidential.current);
  };

  /** The form told the blobs its files now have, at once: the next save needs them. */
  const takeBlobs = (map: Map<string, string>) =>
    flushSync(() => {
      state.setAttachments((current) => current.map(withSavedBlob(map)));
      pics.setImages((current) => current.map(withSavedBlob(map)));
    });

  /** The mail with the files kept in the browser uploaded, and the form told their blobs. */
  const released = async <T extends OutgoingMail>(mail: T): Promise<T> => {
    const { map, mail: done } = await held.release(mail);
    if (map.size) takeBlobs(map);
    return done;
  };

  /** The files in Stalwart into the browser, then the draft that held them (and the text) goes. */
  const withdrawDraft = async () => {
    // Off again before its turn came: the draft stays. A form closed meanwhile saves no new one.
    if (!state.confidential.current) return;
    takeBlobs(await held.pull(latestFiles.current));
    const saved = state.savedDraft.current;
    if (!saved) return;
    await removeDraft(client, saved);
    state.savedDraft.current = null;
    state.setSavedAt(null);
    void queryClient.invalidateQueries({ queryKey: [saved.accountId, "emails"] });
  };

  const switches = useRef(0);
  /**
   * "Vertraulich senden" on: an encrypted mail is no draft, so the unencrypted one goes, after a
   * save under way, which still writes it. Off again, the next save waits until it is gone.
   */
  const switchEncrypt = async (on: boolean) => {
    switches.current += 1;
    const mine = switches.current;
    if (!on) return state.setEncrypt(false);
    if (!fitsEncrypted(filesNow.map((file) => file.size))) {
      onError(m.mail_encrypted_too_large({ size: formatSize(HELD_LIMIT) }));
      return;
    }
    state.setEncrypt(true);
    state.setUploading((n) => n + 1);
    try {
      await inTurn(state.saving, withdrawDraft);
    } catch (error) {
      // Switched again meanwhile: that one decides, and deletes the draft itself if it is on.
      if (mine !== switches.current) return;
      state.setEncrypt(false);
      onError(m.common_error({ message: (error as Error).message }));
    } finally {
      state.setUploading((n) => n - 1);
    }
  };

  const upload = async (files: FileList | File[] | null) => {
    if (!files) return;
    const placed: number[] = [];
    for (const file of Array.from(files)) {
      state.setUploading((n) => n + 1);
      try {
        const attachment = await place(file, placed);
        placed.push(attachment.size);
        state.setAttachments((current) => [...current, attachment]);
      } catch (error) {
        onError(m.common_error({ message: (error as Error).message }));
      } finally {
        state.setUploading((n) => n - 1);
      }
    }
  };

  return { place, released, switchEncrypt, upload };
};

/**
 * Files shared from another app become attachments once the form is filled (which sets the
 * attachments of a new mail to none) and the sender is known.
 */
export const useSharedFiles = (
  state: ComposerState,
  prefill: ComposePrefill | undefined,
  sendAccountId: string,
  upload: (files: File[]) => Promise<void>,
) => {
  const sharedUploaded = useRef(false);
  useEffect(() => {
    if (sharedUploaded.current || !state.initialized.current || !prefill?.files?.length) return;
    if (!sendAccountId) return;
    sharedUploaded.current = true;
    void upload(prefill.files);
  });
};
