import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageFiles } from "./message-files";

vi.mock("@/chat-core/use-emoji-ranking", () => ({
  useEmojiRanking: () => ({ quick: ["👍", "❤️", "🎉"], frequent: [] }),
}));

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

describe("MessageFiles photo menu", () => {
  const openMenu = async (urls: Record<string, string>, onReact = vi.fn()) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    render(<MessageFiles files={[photo]} urls={urls} actions={{ onReact, reacted: ["👍"] }} />);
    fireEvent.contextMenu(screen.getByRole("button", { name: /IMG_3639/ }), {
      button: 2,
      clientX: 20,
      clientY: 10,
    });
    return screen.findByRole("menu", { name: /IMG_3639/ });
  };
  const names = () => screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());

  it("reacts from the row and marks one's own reaction", async () => {
    const onReact = vi.fn();
    await openMenu(urls, onReact);
    const own = screen.getByRole("menuitemcheckbox", { name: "Mit 👍 daumen hoch reagieren" });
    expect(own.getAttribute("aria-checked")).toBe("true");
    const party = screen.getByRole("menuitemcheckbox", { name: "Mit 🎉 party reagieren" });
    expect(party.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(party);
    expect(onReact).toHaveBeenCalledWith("🎉");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("goes along the row with the arrow keys", async () => {
    await openMenu(urls);
    const first = screen.getByRole("menuitemcheckbox", { name: "Mit 👍 daumen hoch reagieren" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Mit ❤️ herz reagieren");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toContain("Bild öffnen");
  });

  it("copies and saves only once a confidential photo is open", async () => {
    vi.stubGlobal("ClipboardItem", class {});
    Object.assign(navigator, { clipboard: { write: vi.fn() } });
    await openMenu({});
    expect(names()).toEqual(["Bild öffnen"]);
    cleanup();
    await openMenu(urls);
    expect(names()).toEqual(["Bild öffnen", "Bild kopieren", "Bild speichern"]);
  });

  it("leaves the browser's menu where the message offers nothing", () => {
    render(<MessageFiles files={[photo]} urls={urls} />);
    const shown = fireEvent.contextMenu(screen.getByRole("button", { name: /IMG_3639/ }), {
      button: 2,
      clientX: 20,
      clientY: 10,
    });
    expect(shown).toBe(true);
  });
});
