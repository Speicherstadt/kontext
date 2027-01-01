/** Wo es in einem wieder geöffneten Entwurf weitergeht: über dem Zitat, ohne Zitat am Ende. */
import { cleanup, renderHook } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import { FORWARD_MARKER } from "@/lib/compose";
import { EMPTY_BOOK } from "@/lib/signature-book";
import { richText } from "@/mail-core/rich-text";
import { NO_COMPANY, signaturesOf } from "@/mail-core/signature/choice";
import { type FillInput, useComposerFill } from "./composer-fill";
import { useComposerState } from "./composer-state";

const jonas: Identity = {
  id: "jonas",
  name: "Jonas Weber",
  email: "jonas@weber.test",
  replyTo: null,
  bcc: null,
  textSignature: "",
  htmlSignature: "",
};

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  cleanup();
});

const draft = (body: string, inReplyTo: string[] | null) => ({
  id: "m1",
  from: [{ name: jonas.name, email: jonas.email }],
  to: [{ name: null, email: "enno@kunde.test" }],
  cc: null,
  inReplyTo,
  receivedAt: "2026-12-01T10:00:00Z",
  htmlBody: [{ partId: "1", type: "text/html" }],
  textBody: [{ partId: "1", type: "text/html" }],
  attachments: [],
  bodyValues: { "1": { value: body } },
});

/** Der Text des geöffneten Entwurfs, nachdem jemand gleich „HIER“ getippt hat. */
const typedInto = (body: string, inReplyTo: string[] | null) => {
  const editor = new Editor({ extensions: richText() });
  editors.push(editor);
  const signatures = signaturesOf([jonas], ({ email }) => email, EMPTY_BOOK, NO_COMPANY, true);
  const source = draft(body, inReplyTo);
  const originalImages = { done: true, urls: {} };
  renderHook(() => {
    const state = useComposerState("draft", "m1", "acc");
    useComposerFill({
      state,
      editor,
      mode: "draft",
      accountId: "acc",
      sourceEmailId: "m1",
      source,
      eml: {},
      asEml: false,
      identities: [jonas],
      signatures,
      sendersReady: true,
      sendAccountId: "acc",
      account: { isPersonal: true, name: jonas.email },
      username: jonas.email,
      myAddresses: [jonas.email],
      ownAddresses: [jonas.email],
      addressesReady: true,
      originalImages,
      originalRemote: false,
      serverEncrypted: { done: true, value: false },
      held: {},
      pics: { setImages: vi.fn() },
      finger: false,
      onClosedForward: vi.fn(),
    } as unknown as FillInput);
  });
  editor.view.dispatch(editor.state.tr.insertText("HIER"));
  return editor.state.doc.textBetween(0, editor.state.doc.content.size, "|");
};

describe("Schreibmarke im geöffneten Entwurf", () => {
  const answer = ["anfrage@kunde.test"];

  it("einer Antwort: über dem Zitat", () => {
    expect(typedInto("<p>Gern.</p><blockquote><p>Frage</p></blockquote>", answer)).toBe(
      "HIERGern.|Frage|",
    );
  });

  it("einer Weiterleitung: über der Mail", () => {
    expect(typedInto(`<p>Zur Info</p><p>${FORWARD_MARKER}</p><p>Frage</p>`, null)).toBe(
      `HIERZur Info|${FORWARD_MARKER}|Frage`,
    );
  });

  it("einer Antwort ohne Zitat: am Ende des Geschriebenen", () => {
    expect(typedInto("<p>Guten Tag,</p><p>gern bis</p>", answer)).toBe("Guten Tag,|gern bisHIER");
  });

  it("einer neuen Mail: am Ende, auch mit einem eigenen Zitat darin", () => {
    expect(typedInto("<blockquote><p>Motto</p></blockquote><p>bis</p>", null)).toBe(
      "Motto|bisHIER",
    );
  });
});
