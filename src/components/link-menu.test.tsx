import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { inspectLink } from "@/lib/link-check";
import { LinkMenu, type LinkMenuState } from "./link-menu";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const stateFor = (href: string, text: string, link = document.createElement("a")) => {
  const target = inspectLink(href, text);
  if (!target) throw new Error(`no web link: ${href}`);
  return { place: { x: 40, y: 30, fromKeyboard: false }, link, href, target } as LinkMenuState;
};

/** As the reading pane holds it: closing takes the menu away. */
const Pane = (props: { state: LinkMenuState; onAsk: () => void; onClose: () => void }) => {
  const [state, setState] = useState<LinkMenuState | null>(props.state);
  const close = () => {
    props.onClose();
    setState(null);
  };
  return <LinkMenu state={state} onAsk={props.onAsk} onClose={close} />;
};

const show = (state: LinkMenuState, onAsk = vi.fn(), onClose = vi.fn()) => {
  render(
    <ToastProvider>
      <Pane state={state} onAsk={onAsk} onClose={onClose} />
    </ToastProvider>,
  );
  return { onAsk, onClose };
};

const item = (name: string) => screen.getByRole("menuitem", { name });

describe("LinkMenu", () => {
  it("names the link's domain above its entries, as the status line does", () => {
    show(stateFor("https://portal.example/rechnung", "Rechnung ansehen"));
    const menu = screen.getByRole("menu", { name: "Link zu portal.example" });
    expect(menu.textContent).toMatch(/^portal\.example/);
    expect(screen.getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual([
      "Link öffnen",
      "Link kopieren",
    ]);
    // The anchor point lies where the right-click was.
    const anchor = document.querySelector<HTMLElement>("span[aria-hidden='true'].fixed");
    expect([anchor?.style.left, anchor?.style.top]).toEqual(["40px", "30px"]);
  });

  it("opens an ordinary link at once, without asking", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { onAsk, onClose } = show(stateFor("https://portal.example/rechnung", "Rechnung"));
    fireEvent.click(item("Link öffnen"));

    expect(open).toHaveBeenCalledWith(
      "https://portal.example/rechnung",
      "_blank",
      "noopener,noreferrer",
    );
    expect(onAsk).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("asks first before a suspicious link, as a click does", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const state = stateFor("https://b.example/login", "https://a.example");
    const { onAsk } = show(state);
    fireEvent.click(item("Link öffnen"));

    expect(open).not.toHaveBeenCalled();
    expect(onAsk).toHaveBeenCalledWith({ href: state.href, target: state.target });
  });

  it("copies the real target, not the text the link shows", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    show(stateFor("https://b.example/login", "https://a.example"));
    fireEvent.click(item("Link kopieren"));

    await waitFor(() => expect(screen.getByText("Link kopiert")).not.toBeNull());
    expect(writeText).toHaveBeenCalledWith("https://b.example/login");
  });

  it("marks a suspicious link's domain as the status line does", () => {
    show(stateFor("https://b.example/login", "https://a.example"));
    const host = screen.getByText("b.example", { exact: true });
    expect(host.closest(".text-danger")).not.toBeNull();
  });

  it("gives the focus back to the link when it closes", async () => {
    const link = document.createElement("a");
    link.href = "https://portal.example/";
    document.body.append(link);
    show(stateFor("https://portal.example/", "Portal", link));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    await waitFor(() => expect(document.activeElement).toBe(link));
    link.remove();
  });

  it("says a suspicious link is one, also to a screen reader", () => {
    show(stateFor("https://b.example/login", "https://a.example"));
    expect(screen.getByRole("menu", { name: "Verdächtiger Link zu b.example" })).not.toBeNull();
  });

  it("closes when the page scrolls, which would leave it beside another link", () => {
    const { onClose } = show(stateFor("https://portal.example/", "Portal"));
    fireEvent.scroll(document.body);

    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
