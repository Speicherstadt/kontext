import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageFiles } from "./message-files";

vi.mock("@/chat-core/use-emoji-ranking", () => ({
  useEmojiRanking: () => ({ quick: ["👍", "❤️", "🎉"], frequent: [] }),
}));

const photo = { id: "f1", name: "IMG_3639.jpg", type: "image/jpeg", size: 853_000 };
const opened = { f1: { url: "blob:photo", blob: new Blob(["jpg"], { type: "image/jpeg" }) } };

const openPhoto = (files?: typeof opened) => {
  render(<MessageFiles files={[photo]} opened={files} />);
  fireEvent.click(screen.getByRole("button", { name: /IMG_3639/ }));
  return screen.getByRole("link", { name: "Herunterladen" });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("MessageFiles photo download", () => {
  const onIPhone = (fetcher: ReturnType<typeof vi.fn>) => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("CSS", { supports: (c: string) => c === "-webkit-touch-callout: none" });
    vi.stubGlobal("fetch", fetcher);
    Object.assign(navigator, { canShare: () => true, share });
    return share;
  };
  const sharedFrom = async (link: HTMLElement, share: ReturnType<typeof onIPhone>) => {
    await waitFor(() => {
      fireEvent.click(link);
      expect(share).toHaveBeenCalledOnce();
    });
    return share.mock.calls[0]![0].files[0] as File;
  };

  it("opens the share sheet on an iPhone instead of leaving the app", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(["jpg"]) });
    const share = onIPhone(fetcher);
    const file = await sharedFrom(openPhoto(), share);
    expect(file.name).toBe("IMG_3639.jpg");
    expect(fetcher).toHaveBeenCalledWith("/api/chat/files/f1");
  });

  it("teilt ein vertrauliches Foto ohne fetch, den die CSP auf blob: verbietet", async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const share = onIPhone(fetcher);
    const file = await sharedFrom(openPhoto(opened), share);
    expect(file.name).toBe("IMG_3639.jpg");
    expect(file.size).toBe(3);
    expect(fetcher).not.toHaveBeenCalled();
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
  const openMenu = async (files: Partial<typeof opened>, onReact = vi.fn()) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    render(<MessageFiles files={[photo]} opened={files} actions={{ onReact, reacted: ["👍"] }} />);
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
    await openMenu(opened, onReact);
    const own = screen.getByRole("menuitemcheckbox", { name: "Mit 👍 daumen hoch reagieren" });
    expect(own.getAttribute("aria-checked")).toBe("true");
    const party = screen.getByRole("menuitemcheckbox", { name: "Mit 🎉 party reagieren" });
    expect(party.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(party);
    expect(onReact).toHaveBeenCalledWith("🎉");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("goes along the row with the arrow keys", async () => {
    await openMenu(opened);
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
    await openMenu(opened);
    expect(names()).toEqual(["Bild öffnen", "Bild kopieren", "Bild speichern"]);
  });

  it("leaves the browser's menu where the message offers nothing", () => {
    render(<MessageFiles files={[photo]} opened={opened} />);
    const shown = fireEvent.contextMenu(screen.getByRole("button", { name: /IMG_3639/ }), {
      button: 2,
      clientX: 20,
      clientY: 10,
    });
    expect(shown).toBe(true);
  });
});

describe("MessageFiles voice message", () => {
  it("liest Länge und Wellenform einer vertraulichen Sprachnachricht ohne fetch", async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetcher);
    // 7 s für genau die drei entschlüsselten Bytes, sonst nichts.
    vi.stubGlobal(
      "OfflineAudioContext",
      class {
        async decodeAudioData(bytes: ArrayBuffer) {
          if (bytes.byteLength !== 3) throw new Error("falsche Daten");
          return { duration: 7, getChannelData: () => new Float32Array([0.2, 1]) };
        }
      },
    );
    const voice = { id: "v1", name: "Sprachnachricht.webm", type: "audio/webm", size: 3 };
    const blob = new Blob(["ogg"], { type: "audio/webm" });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MessageFiles files={[voice]} opened={{ v1: { url: "blob:voice", blob } }} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("group", { name: "Sprachnachricht, 0:07" })).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
