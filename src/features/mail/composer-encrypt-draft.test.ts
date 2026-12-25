import { QueryClient } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JmapClient } from "@/jmap/client";
import type { OutgoingImage } from "@/jmap/mail";
import type { Identity, Mailbox } from "@/jmap/types";
import { flushDrafts } from "@/lib/draft-flush";
import { isHeld } from "@/lib/held-files";
import { type DraftInput, useComposerDraft } from "./composer-draft";
import { outgoingMail, useComposerFiles } from "./composer-files";
import type { useComposerImages } from "./composer-images";
import { useComposerState } from "./composer-state";
import { useHeldFiles } from "./use-held-files";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useBlocker: () => undefined,
  useNavigate: () => navigate,
}));
vi.mock("@/components/ui/confirm", () => ({ useConfirm: () => async () => true }));

type Part = { blobId: string; name: string; cid: string | null };
type Stored = { subject: string; parts: Part[] };
type Create = { subject: string; bodyStructure: unknown };

/** Alle Teile mit einem Blob, wie sie in `bodyStructure` stehen. */
const partsIn = (node: unknown): Part[] => {
  const { blobId, name, cid, subParts } = node as Partial<Part> & { subParts?: unknown[] };
  return [
    ...(blobId ? [{ blobId, name: name ?? "", cid: cid ?? null }] : []),
    ...(subParts ?? []).flatMap(partsIn),
  ];
};

/**
 * Stalwart im Kleinen: Ein gespeicherter Entwurf gibt seinen Dateien eigene Blobs, die mit ihm
 * gehen (lib/draft-blobs.ts). `hold` hält die nächste Anfrage dieser Art auf, bis man sie freigibt
 * (mit einem Fehler: ablehnt).
 */
const fakeServer = () => {
  const mails = new Map<string, Stored>();
  const uploads = new Set<string>();
  const written: string[] = [];
  const held = new Map<string, Promise<void>>();
  let count = 0;
  let mayDestroy = true;
  const pass = async (kind: string) => {
    const gate = held.get(kind);
    held.delete(kind);
    await gate;
  };
  const known = (blobId: string) =>
    uploads.has(blobId) ||
    [...mails.values()].some((mail) => mail.parts.some((part) => part.blobId === blobId));

  const create = ({ subject, bodyStructure }: Create) => {
    const parts = partsIn(bodyStructure);
    if (!parts.every((part) => known(part.blobId))) throw new Error("blobNotFound");
    const id = `m${++count}`;
    mails.set(id, {
      subject,
      parts: parts.map((part, index) => ({ ...part, blobId: `${id}-${index}` })),
    });
    written.push(subject);
    return { draft: { id } };
  };
  const destroy = (ids: string[]) => {
    const refused = ids.filter((id) => !mayDestroy || !mails.delete(id));
    const type = mayDestroy ? "notFound" : "forbidden";
    return refused.length ? Object.fromEntries(refused.map((id) => [id, { type }])) : null;
  };

  const client = {
    call: async (method: string, args: Record<string, unknown>) => {
      if (method === "Email/get") {
        const [id] = args.ids as string[];
        return { list: [{ attachments: mails.get(id!)?.parts ?? [] }] };
      }
      const wanted = args.create as { draft: Create } | undefined;
      await pass(wanted ? "save" : "remove");
      return {
        created: wanted && create(wanted.draft),
        notDestroyed: destroy((args.destroy as string[] | undefined) ?? []),
      };
    },
    upload: async (_accountId: string, blob: Blob) => {
      await pass("upload");
      const blobId = `u${++count}`;
      uploads.add(blobId);
      return { blobId, size: blob.size, type: blob.type };
    },
    download: async (_accountId: string, blobId: string) => {
      await pass("download");
      if (!known(blobId)) throw new Error("blobNotFound");
      return new Blob(["x"]);
    },
  } as unknown as JmapClient;

  return {
    client,
    written,
    subjects: () => [...mails.values()].map((mail) => mail.subject),
    files: () => [...mails.values()].flatMap((mail) => mail.parts.map((part) => part.name)),
    /** Der Upload läuft ab: Nur noch der Entwurf hat die Datei. */
    dropUploads: () => uploads.clear(),
    /** Der Entwurf wird anderswo gelöscht, etwa in einem anderen Tab. */
    deleteElsewhere: () => mails.clear(),
    refuseRemoving: () => {
      mayDestroy = false;
    },
    hold: (kind: "save" | "remove" | "upload" | "download") => {
      const gate = Promise.withResolvers<void>();
      held.set(kind, gate.promise);
      return (error?: Error) => (error ? gate.reject(error) : gate.resolve());
    },
  };
};

/** Das Formular mit seinem echten Speichern, seinen echten Dateien und dem Server oben. */
const writing = (server = fakeServer()) => {
  const show = vi.fn();
  const queryClient = new QueryClient();
  const { result, rerender } = renderHook(() => {
    const { client } = server;
    const state = useComposerState("new", undefined, "jonas");
    const held = useHeldFiles(client, "jonas");
    const [images, setImages] = useState<OutgoingImage[]>([]);
    const pics = {
      images,
      setImages,
      outgoing: (html: string) => ({ html, images }),
    } as unknown as ReturnType<typeof useComposerImages>;
    const files = useComposerFiles({
      state,
      pics,
      held,
      client,
      queryClient,
      onError: (message) => show(message),
    });
    const identity = { id: "i1", name: "Jonas", email: "jonas@example.test" } as Identity;
    const outgoing = {
      state,
      editor: null,
      pics,
      sendAccountId: "jonas",
      ownId: "jonas",
      identity,
      myName: "Jonas",
      autocrypt: null,
    };
    const draft = useComposerDraft({
      state,
      client,
      queryClient,
      mode: "new",
      editor: null,
      pics,
      identity,
      drafts: { id: "d1" } as Mailbox,
      draftMail: () => files.released(outgoingMail(outgoing, { draft: true })),
      toast: { show } as unknown as DraftInput["toast"],
    });
    return { state, files, draft, pics };
  });
  result.current.state.initialized.current = true;
  rerender();
  const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
  return {
    server,
    show,
    form: () => result.current,
    wait,
    type: (subject: string) => act(() => result.current.state.setSubject(subject)),
    attach: () =>
      act(() => result.current.files.upload([new File(["x"], "plan.pdf", { type: "a/b" })])),
    /** Ein Bild im Text (composer-images.ts). */
    picture: () =>
      act(async () => {
        const { files, pics } = result.current;
        const placed = await files.place(new File(["x"], "foto.png", { type: "image/png" }));
        pics.setImages((current) => [...current, { ...placed, cid: "foto" }]);
      }),
    /** Schaltet um, ohne auf das Umschalten zu warten. */
    lock: async (on: boolean) => {
      act(() => void result.current.files.switchEncrypt(on));
      await wait();
    },
  };
};

const AUTOSAVE = 2100;

beforeEach(() => {
  navigate.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("„Vertraulich senden“ an: kein Klartext-Entwurf auf dem Server", () => {
  it("auch wenn eine Speicherung noch auf die laufende wartet", async () => {
    const { server, type, wait, lock } = writing();
    const release = server.hold("save");
    await type("Erster");
    await wait(AUTOSAVE);
    await type("Zweiter");
    await wait(AUTOSAVE);
    await lock(true);
    release();
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual([]);
    expect(server.written).toEqual(["Erster"]);
  });

  it("auch wenn mehrere warten", async () => {
    const { server, type, wait, lock } = writing();
    const release = server.hold("save");
    for (const subject of ["Erster", "Zweiter", "Dritter"]) {
      await type(subject);
      await wait(AUTOSAVE);
    }
    await lock(true);
    release();
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual([]);
  });

  it("auch wenn mehrere Speicherungen davor zugleich gewartet haben", async () => {
    const { server, type, wait, lock } = writing();
    const release = server.hold("save");
    for (const subject of ["Erster", "Zweiter", "Dritter"]) {
      await type(subject);
      await wait(AUTOSAVE);
    }
    release();
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual(["Dritter"]);
    await lock(true);
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual([]);
  });

  it("schreibt ihn nicht mehr, wenn beim Umschalten noch eine Datei dafür hochgeht", async () => {
    const { server, type, wait, lock, attach } = writing();
    await lock(true);
    await attach();
    await lock(false);
    const release = server.hold("upload");
    await type("Mit Plan");
    await wait(AUTOSAVE);
    await lock(true);
    release();
    await wait(AUTOSAVE);
    expect(server.written).toEqual([]);
  });

  it("auch bei der Abmeldung, die auf die laufende Speicherung wartet", async () => {
    const { server, type, wait, lock } = writing();
    const release = server.hold("save");
    await type("Erster");
    await wait(AUTOSAVE);
    await type("Zweiter");
    const flushed = vi.fn();
    void flushDrafts().then(() => flushed(server.subjects()));
    await lock(true);
    release();
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual([]);
    expect(flushed).toHaveBeenCalledOnce();
  });

  it("und die Abmeldung wartet, bis der Entwurf gelöscht ist", async () => {
    const { server, type, wait, lock } = writing();
    await type("Angebot");
    await wait(AUTOSAVE);
    const release = server.hold("remove");
    await lock(true);
    const flushed = vi.fn();
    void flushDrafts().then(() => flushed(server.subjects()));
    await wait();
    expect(flushed).not.toHaveBeenCalled();
    release();
    await wait();
    expect(flushed).toHaveBeenCalledWith([]);
  });

  it("nimmt die Datei mit, die erst die laufende Speicherung in den Entwurf legt", async () => {
    const { server, type, wait, lock, attach, form } = writing();
    await type("Mit Plan");
    await attach();
    const release = server.hold("save");
    await wait(AUTOSAVE);
    await lock(true);
    release();
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual([]);
    expect(form().state.attachments.map((file) => isHeld(file.blobId))).toEqual([true]);
  });

  it("nimmt auch das Bild im Text mit, das erst die laufende Speicherung in den Entwurf legt", async () => {
    const { server, type, wait, lock, picture, form } = writing();
    await type("Mit Foto");
    await picture();
    const release = server.hold("save");
    await wait(AUTOSAVE);
    await lock(true);
    release();
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual([]);
    expect(form().pics.images.map((image) => isHeld(image.blobId))).toEqual([true]);
  });

  it("bleibt an, wenn die laufende Speicherung abgelehnt wird", async () => {
    const { server, type, wait, lock, form, show } = writing();
    await type("Erster");
    await wait(AUTOSAVE);
    const release = server.hold("save");
    await type("Zweiter");
    await wait(AUTOSAVE);
    await lock(true);
    release(new Error("offline"));
    await wait(AUTOSAVE);
    expect(form().state.encrypt).toBe(true);
    expect(show).not.toHaveBeenCalled();
    expect(server.subjects()).toEqual([]);
  });

  it("auch wenn der Entwurf davor anderswo gelöscht und neu gespeichert wurde", async () => {
    const { server, type, wait, lock } = writing();
    await type("Erster");
    await wait(AUTOSAVE);
    server.deleteElsewhere();
    for (const subject of ["Zweiter", "Dritter"]) {
      await type(subject);
      await wait(AUTOSAVE);
      expect(server.subjects()).toEqual([subject]);
    }
    await lock(true);
    expect(server.subjects()).toEqual([]);
  });

  it("bleibt an, wenn nur das Löschen eines früheren Einschaltens scheitert", async () => {
    const { server, type, wait, lock, form, show } = writing();
    await type("Angebot");
    await wait(AUTOSAVE);
    const release = server.hold("remove");
    await lock(true);
    await lock(false);
    await lock(true);
    release(new Error("offline"));
    await wait(AUTOSAVE);
    expect(form().state.encrypt).toBe(true);
    expect(show).not.toHaveBeenCalled();
    expect(server.subjects()).toEqual([]);
  });

  it("geht wieder aus und sagt es, wenn der Server den Entwurf nicht löscht", async () => {
    const { server, type, wait, lock, form, show } = writing();
    await type("Angebot");
    await wait(AUTOSAVE);
    server.refuseRemoving();
    await lock(true);
    expect(form().state.encrypt).toBe(false);
    expect(show).toHaveBeenCalledOnce();
  });

  it("meldet kein „Entwurf gespeichert“, wenn „Als Entwurf speichern“ noch wartete", async () => {
    const { server, type, wait, lock, form, show } = writing();
    const release = server.hold("save");
    await type("Erster");
    await wait(AUTOSAVE);
    act(() => void form().draft.store());
    await lock(true);
    release();
    await wait();
    expect(show.mock.calls.map(([, kind]) => kind)).toEqual(["error"]);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("„Vertraulich senden“ wieder aus: der Inhalt ist wieder ein Entwurf", () => {
  const onAndOff = async () => {
    const mail = writing();
    await mail.type("Angebot");
    await mail.wait(AUTOSAVE);
    expect(mail.server.subjects()).toEqual(["Angebot"]);
    await mail.lock(true);
    expect(mail.server.subjects()).toEqual([]);
    return mail;
  };

  it("von selbst", async () => {
    const { server, wait, lock } = await onAndOff();
    await lock(false);
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual(["Angebot"]);
  });

  it("von selbst, auch wenn dazwischen getippt und gewartet wurde", async () => {
    const { server, wait, lock, type } = await onAndOff();
    await type("Angebot 2");
    await wait(AUTOSAVE);
    await lock(false);
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual(["Angebot 2"]);
  });

  it("gleich beim Schließen", async () => {
    const { server, lock, form } = await onAndOff();
    await lock(false);
    await act(() => form().draft.close());
    expect(server.subjects()).toEqual(["Angebot"]);
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("gleich bei der Abmeldung, auch nach einer während „Vertraulich“", async () => {
    const { server, wait, lock } = await onAndOff();
    await act(() => flushDrafts());
    expect(server.subjects()).toEqual([]);
    await lock(false);
    await act(() => flushDrafts());
    await wait();
    expect(server.subjects()).toEqual(["Angebot"]);
  });

  it("auch wenn der alte beim Ausschalten noch gelöscht wird, einmal und mit seiner Datei", async () => {
    const { server, type, wait, lock, attach, form } = writing();
    await type("Mit Plan");
    await attach();
    await wait(AUTOSAVE);
    server.dropUploads();
    const release = server.hold("download");
    await lock(true);
    await lock(false);
    await wait(AUTOSAVE);
    await act(async () => {
      const closing = form().draft.close();
      release();
      await vi.advanceTimersByTimeAsync(AUTOSAVE);
      await closing;
    });
    expect(server.subjects()).toEqual(["Mit Plan"]);
    expect(server.files()).toEqual(["plan.pdf"]);
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("auch wenn „Als Entwurf speichern“ noch wartete, während an- und ausgeschaltet wurde", async () => {
    const { server, type, wait, lock, form, show } = writing();
    const release = server.hold("save");
    await type("Angebot");
    await wait(AUTOSAVE);
    act(() => void form().draft.store());
    await lock(true);
    await lock(false);
    release();
    await wait(AUTOSAVE);
    expect(show).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledOnce();
    expect(server.subjects()).toEqual(["Angebot"]);
  });

  it("auch wenn das Schließen noch speicherte, während an- und ausgeschaltet wurde", async () => {
    const { server, type, wait, lock, form } = writing();
    await type("Angebot");
    const release = server.hold("save");
    act(() => void form().draft.close());
    await wait();
    await lock(true);
    await lock(false);
    release();
    await wait(AUTOSAVE);
    expect(navigate).toHaveBeenCalledOnce();
    expect(server.subjects()).toEqual(["Angebot"]);
  });
});

describe("eine Speicherung, die wartet", () => {
  it("lässt nicht im Entwurf stehen, was danach zurückgenommen wurde", async () => {
    const { server, type, wait } = writing();
    const release = server.hold("save");
    await type("Erster");
    await wait(AUTOSAVE);
    await type("Angebot");
    await wait(AUTOSAVE);
    await type("Angebot intern");
    release();
    await wait();
    await type("Angebot");
    await wait(AUTOSAVE);
    expect(server.subjects()).toEqual(["Angebot"]);
  });
});
