import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { newFolderPlaces } from "@/lib/mailboxes";
import { NewFolderDialog } from "./new-folder-dialog";

const create = vi.hoisted(() => vi.fn(async (_input: unknown) => undefined));
vi.mock("./queries", () => ({
  useCreateMailbox: () => ({ mutateAsync: create, isPending: false }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => undefined;

afterEach(() => {
  cleanup();
  create.mockClear();
});

const folder = (id: string, mayCreateChild: boolean, parentId: string | null = null): Mailbox => ({
  id,
  name: id,
  role: null,
  parentId,
  sortOrder: 0,
  totalEmails: 0,
  unreadEmails: 0,
  myRights: { mayCreateChild },
});

const open = (
  mailboxes: Mailbox[],
  mayCreateTopLevel: boolean | undefined,
  defaultParentId: string | null = null,
) => {
  render(
    <NewFolderDialog
      open
      onOpenChange={() => undefined}
      accountId="acc"
      title="Neuer Ordner"
      places={newFolderPlaces(mailboxes, mayCreateTopLevel)}
      defaultParentId={defaultParentId}
    />,
  );
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Neu" } });
};

const choices = () => {
  fireEvent.click(screen.getByRole("combobox"));
  return screen.getAllByRole("option").map((option) => option.textContent);
};

const submit = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Ordner anlegen" }));
  await waitFor(() => expect(create).toHaveBeenCalled());
  return create.mock.calls[0]?.[0];
};

describe("Elternordner beim Anlegen", () => {
  it("bietet mit dem Recht ganz oben „—“ und alle Ordner an, wie bisher", async () => {
    open([folder("a", true), folder("b", true)], true);
    expect(choices()).toEqual(["—", "a", "b"]);
    fireEvent.click(screen.getByRole("option", { name: "—" }));
    expect(await submit()).toEqual({ name: "Neu", parentId: null });
  });

  it("bietet in einem übergebenen Postfach nur Ordner mit mayCreateChild an, ohne „—“", async () => {
    open([folder("a", true), folder("b", false), folder("c", true, "b")], false);
    // „c“ liegt unter „b“, nicht unter „a“, auch wenn „b“ selbst fehlt.
    expect(choices()).toEqual(["a", expect.stringMatching(/^cb+$/)]);
    fireEvent.click(screen.getByRole("option", { name: /^c/ }));
    expect(await submit()).toEqual({ name: "Neu", parentId: "c" });
  });

  it("wählt dort einen erlaubten Ordner vor, nie die oberste Ebene", async () => {
    open([folder("b", false), folder("a", true)], false);
    expect(await submit()).toEqual({ name: "Neu", parentId: "a" });
  });

  it("wählt den offenen Ordner vor, wenn er selbst Unterordner aufnimmt", async () => {
    open([folder("a", true), folder("b", true)], false, "b");
    expect(await submit()).toEqual({ name: "Neu", parentId: "b" });
  });

  it("wählt einen offenen Ordner ohne mayCreateChild nicht vor", async () => {
    open([folder("a", true), folder("b", false)], false, "b");
    expect(await submit()).toEqual({ name: "Neu", parentId: "a" });
  });

  it("legt ganz oben an, wenn der offene Ordner nichts aufnimmt, aber die oberste Ebene erlaubt ist", async () => {
    open([folder("a", true), folder("b", false)], true, "b");
    expect(await submit()).toEqual({ name: "Neu", parentId: null });
  });
});
