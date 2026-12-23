import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageItems } from "./message-actions";
import { MessageFiles } from "./message-files";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

const photo = { id: "f1", name: "IMG_3639.jpg", type: "image/jpeg", size: 853_000 };
const urls = { f1: "blob:photo" };

const openPhoto = () => {
  render(<MessageFiles files={[photo]} urls={urls} />);
  fireEvent.click(screen.getByRole("button", { name: /IMG_3639/ }));
  return screen.getByRole("link", { name: "Herunterladen" });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("MessageFiles photo download", () => {
  it("opens the share sheet on an iPhone instead of leaving the app", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("CSS", { supports: (c: string) => c === "-webkit-touch-callout: none" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(["jpg"]) }),
    );
    Object.assign(navigator, { canShare: () => true, share });
    const link = openPhoto();
    await waitFor(() => {
      fireEvent.click(link);
      expect(share).toHaveBeenCalledOnce();
    });
    expect(share.mock.calls[0]![0].files[0].name).toBe("IMG_3639.jpg");
  });

  it("keeps the plain download elsewhere", () => {
    const fetcher = vi.fn();
    vi.stubGlobal("CSS", { supports: () => false });
    vi.stubGlobal("fetch", fetcher);
    const link = openPhoto();
    expect(link.getAttribute("download")).toBe("IMG_3639.jpg");
    expect(fireEvent.click(link)).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

/** Beginnt das Ziehen und gibt zurück, welche Datei der Drag dann trägt. */
const draggedFrom = (element: Element) => {
  const setData = vi.fn();
  fireEvent.dragStart(element, { dataTransfer: { setData } });
  return setData.mock.calls.find(([type]) => type === "DownloadURL")?.[1];
};

describe("MessageFiles aus der App ziehen", () => {
  const origin = window.location.origin;
  const thumbed = { ...photo, thumb: true };

  it("gibt das Foto mit, nicht das kleine Bild", () => {
    const { container } = render(<MessageFiles files={[thumbed]} />);
    const picture = container.querySelector("img")!;
    expect(picture.getAttribute("src")).toBe("/api/chat/files/f1?thumb=1");
    expect(draggedFrom(picture)).toBe(`image/jpeg:IMG_3639.jpg:${origin}/api/chat/files/f1`);
  });

  it("gibt ein Foto aus einem vertraulichen Kanal mit", () => {
    const { container } = render(<MessageFiles files={[photo]} urls={urls} />);
    expect(draggedFrom(container.querySelector("img")!)).toBe("image/jpeg:IMG_3639.jpg:blob:photo");
  });

  it("gibt andere Dateien mit", () => {
    const pdf = { id: "f2", name: "Aufmaß.pdf", type: "application/pdf", size: 10 };
    render(<MessageFiles files={[pdf]} />);
    expect(draggedFrom(screen.getByRole("link", { name: /Aufmaß/ }))).toBe(
      `application/pdf:Aufmaß.pdf:${origin}/api/chat/files/f2`,
    );
  });

  it("zeigt unter der Maus das Foto selbst, unter dem Finger weiter das kleine Bild", async () => {
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = async () => {};
      },
    );
    const { container } = render(<MessageFiles files={[thumbed]} />);
    const tile = screen.getByRole("button", { name: /IMG_3639/ });
    const src = () => container.querySelector("img")!.getAttribute("src");
    // jsdom kennt kein pointerType: das Ereignis bekommt es von Hand.
    const enter = (pointerType: string) =>
      fireEvent(
        tile,
        Object.assign(new MouseEvent("pointerover", { bubbles: true }), { pointerType }),
      );
    enter("touch");
    await Promise.resolve();
    expect(src()).toBe("/api/chat/files/f1?thumb=1");
    enter("mouse");
    await waitFor(() => expect(src()).toBe("/api/chat/files/f1"));
  });
});

describe("Rechtsklick auf ein Foto", () => {
  it("bietet Kopieren und Herunterladen an, darunter die Aktionen der Nachricht", () => {
    render(<MessageFiles files={[photo]} menu={<MessageItems actions={{ onReply: vi.fn() }} />} />);
    fireEvent.contextMenu(screen.getByRole("button", { name: /IMG_3639/ }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual([
      "Bild kopieren",
      "Herunterladen",
      "Im Thread antworten",
    ]);
  });

  it("lässt das Menü des Browsers, solange das Foto noch nicht entschlüsselt ist", () => {
    render(<MessageFiles files={[photo]} urls={{}} />);
    expect(fireEvent.contextMenu(screen.getByRole("button", { name: /IMG_3639/ }))).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
