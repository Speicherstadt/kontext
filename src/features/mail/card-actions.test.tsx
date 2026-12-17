import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary, Mailbox } from "@/jmap/types";

const stub = vi.hoisted(() => ({
  setSeen: vi.fn(async (_ids: string[], _seen: boolean) => undefined),
  remove: vi.fn(async (_ids: string[], _from: string) => undefined),
  close: vi.fn(async () => undefined),
}));

// Der Link zeigt als Attribut, wohin er führt, ausgehend von der gewählten Mail m1.
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    search,
    children,
    ...rest
  }: {
    search: (prev: Record<string, unknown>) => Record<string, unknown>;
    children?: ReactNode;
  }) => (
    <a {...rest} href="/mail" data-search={JSON.stringify(search({ email: "m1" }))}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/mail-core/actions", () => ({
  useEmailActions: () => ({ setSeen: stub.setSeen, remove: stub.remove }),
}));
vi.mock("./message-toolbar-actions", () => ({ useCloseMail: () => stub.close }));
vi.mock("./undo", () => ({ useOfferUndo: () => vi.fn() }));

import { CardActions } from "./card-actions";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const mail = (id: string, mailboxIds: Record<string, boolean>) =>
  ({ id, threadId: "t1", mailboxIds, keywords: { $seen: true } }) as unknown as EmailSummary;

const inbox = {
  id: "inbox",
  role: "inbox",
  myRights: { maySetSeen: true, mayRemoveItems: true },
} as unknown as Mailbox;

// In der Liste ist m1 gewählt; die Karte gehört zu m2, das eine Kopie in „Gesendet“ hat (m2s).
const renderCard = () =>
  render(
    <CardActions
      accountId="a"
      mailbox={inbox}
      mail={mail("m2", { inbox: true })}
      copies={[mail("m2s", { sent: true })]}
      selected={false}
      onCollapse={() => undefined}
    />,
  );

const target = (name: string) =>
  JSON.parse(screen.getByRole("link", { name }).getAttribute("data-search") ?? "{}");

describe("Aktionen einer Karte", () => {
  it("antworten, allen antworten und leiten die Mail der Karte weiter; die gewählte bleibt", () => {
    renderCard();
    expect(target("Antworten")).toEqual({ email: "m1", source: "m2", compose: "reply" });
    expect(target("Allen antworten")).toEqual({ email: "m1", source: "m2", compose: "replyAll" });
    expect(target("Weiterleiten")).toEqual({ email: "m1", source: "m2", compose: "forward" });
  });

  it("markiert unter „Mehr“ die Mail der Karte mit ihren Kopien ungelesen", () => {
    renderCard();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Mehr zu dieser Mail" }), {
      pointerType: "mouse",
      button: 0,
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Als ungelesen markieren" }));
    expect(stub.setSeen).toHaveBeenCalledWith(["m2", "m2s"], false);
  });

  it("löscht unter „Mehr“ die Mail der Karte und ihre Kopie, jede aus ihrem Ordner", async () => {
    renderCard();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Mehr zu dieser Mail" }), {
      pointerType: "mouse",
      button: 0,
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Diese Mail löschen" }));
    await vi.waitFor(() => expect(stub.remove).toHaveBeenCalledTimes(2));
    expect(stub.remove).toHaveBeenCalledWith(["m2"], "inbox");
    expect(stub.remove).toHaveBeenCalledWith(["m2s"], "sent");
    // Nicht die gewählte Mail: die Ansicht bleibt offen.
    expect(stub.close).not.toHaveBeenCalled();
  });
});
