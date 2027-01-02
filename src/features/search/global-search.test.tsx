import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { User } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeSearch, openSearch } from "@/components/shell/open-search";
import { registerDraftFlush } from "@/lib/draft-flush";
import { GlobalSearch } from "./global-search";

const chunk = vi.hoisted(() => Promise.withResolvers<void>());
const open = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
/** Das nachgeladene Paket; kommt erst, wenn der Test es freigibt. */
vi.mock("./hits", async () => {
  await chunk.promise;
  return {
    useHits: (text: string) => ({
      groups: [
        {
          id: "contacts",
          label: "Kontakte",
          hits: [{ id: "one", title: `Zu ${text}`, icon: User, open }],
        },
      ],
      searching: false,
      unanswered: [],
    }),
  };
});

afterEach(() => {
  act(closeSearch);
  cleanup();
});
const field = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Alles durchsuchen" });

describe("GlobalSearch", () => {
  it("schließt nicht, wenn Esc nur die Vorschläge einer Eingabemethode verwirft", () => {
    render(<GlobalSearch />);
    act(openSearch);
    fireEvent.keyDown(field(), { key: "Escape", isComposing: true });
    expect(screen.queryByRole("dialog")).not.toBeNull();
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("zeigt die Bereiche sofort, bevor die Treffer nachgeladen sind", () => {
    render(<GlobalSearch />);
    act(openSearch);
    expect(screen.getByRole("group", { name: "Bereiche" })).not.toBeNull();
    expect(screen.getByRole("option", { name: "Kalender" })).not.toBeNull();
    fireEvent.change(field(), { target: { value: "kal" } });
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Kalender"]);
  });

  it("nimmt Getipptes an, bevor die Treffer nachgeladen sind, und behält Feld und Fokus", async () => {
    render(<GlobalSearch />);
    // Noch im selben Schritt: Nur dann öffnet iOS nach dem Tippen auf den Knopf die Tastatur.
    act(openSearch);
    const before = field();
    expect(document.activeElement).toBe(before);
    fireEvent.change(before, { target: { value: "keller" } });
    expect(screen.getByRole("status").textContent).toBe("Suche läuft …");
    chunk.resolve();
    expect((await screen.findByRole("option")).textContent).toBe("Zu keller");
    expect(field()).toBe(before);
    expect(before.value).toBe("keller");
    expect(document.activeElement).toBe(before);
    fireEvent.change(before, { target: { value: "hoffmann" } });
    expect(screen.getByRole("option").textContent).toBe("Zu hoffmann");
  });

  it("speichert erst die offene Mail als Entwurf und führt dann zum Treffer", async () => {
    chunk.resolve();
    const save = Promise.withResolvers<void>();
    const unregister = registerDraftFlush(() => save.promise);
    render(<GlobalSearch />);
    act(openSearch);
    fireEvent.click(await screen.findByRole("option"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => undefined);
    expect(open).not.toHaveBeenCalled();
    save.resolve();
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
    unregister();
  });
});
