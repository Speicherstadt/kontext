import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentBrowser } from "./document-picker";
import type { DocumentListing, DocumentNode } from "./queries";

const folder = (id: string, name: string): DocumentNode => ({ id, kind: "folder", name });
const mailbox = folder("m", "support@firma.example");
const invoices = folder("r", "Rechnungen");

/** Wie Schreibzeug antwortet: `path` endet mit dem Ordner selbst (sein files/repository.ts `pathTo`). */
const listings: Record<string, DocumentListing> = {
  "": { folder: null, path: [], children: [] },
  m: { folder: mailbox, path: [mailbox], children: [invoices] },
  r: { folder: invoices, path: [mailbox, invoices], children: [] },
};

const answer = (address: string): unknown => {
  const url = new URL(address, "http://localhost");
  if (url.pathname.endsWith("/mailboxes"))
    return [{ accountId: "a", email: mailbox.name, folderId: mailbox.id }];
  if (url.pathname.endsWith("/folders")) return listings[url.searchParams.get("parent") ?? ""];
  return { url: "https://dokumente.example", connected: true };
};

const renderBrowser = () => {
  vi.stubGlobal("fetch", async (address: string) => Response.json(answer(address)));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DocumentBrowser mode="file" onCancel={() => {}} />
    </QueryClientProvider>,
  );
};

const crumbs = () =>
  within(screen.getByRole("navigation", { name: "Ordnerpfad" }))
    .getAllByRole("button")
    .map((crumb) => crumb.textContent);

const openFolder = async (name: string) =>
  fireEvent.click(await within(screen.getByRole("list")).findByRole("button", { name }));

describe("DocumentBrowser", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("names each folder of the path once, the open one last", async () => {
    renderBrowser();
    expect(crumbs()).toEqual(["Meine Dateien"]);

    await openFolder(mailbox.name);
    await screen.findByRole("button", { name: invoices.name });
    expect(crumbs()).toEqual(["Meine Dateien", mailbox.name]);

    await openFolder(invoices.name);
    await waitFor(() => expect(crumbs()).toContain(invoices.name));
    expect(crumbs()).toEqual(["Meine Dateien", mailbox.name, invoices.name]);
  });
});
