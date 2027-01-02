import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import type { Picture, PictureKey } from "@/lib/photo";
import type { SwipeAction } from "@/lib/swipe";
import type { SenderHistory } from "@/mail-core/sender-history";
import { MessageRow } from "./message-row";
import { useSwipeAction } from "./swipe-action";
import type { Group } from "./use-thread-info";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to: _to,
    search: _search,
    ...props
  }: {
    children: ReactNode;
    to?: unknown;
    search?: unknown;
  }) => (
    <a href="/mail" {...props}>
      {children}
    </a>
  ),
  useParams: () => ({ accountId: "a1" }),
}));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => false }));
vi.mock("../categories/queries", () => ({ useCategoryMap: () => ({}) }));
const hint = vi.hoisted(() => ({
  inside: null as string[] | null,
  shielded: [] as string[],
  trusted: [] as string[],
  colleagues: [] as { name: string; email: string }[],
}));
vi.mock("@/mail-core/external-hint", () => ({
  useInsideDomains: () => hint.inside,
  useShieldedDomains: () => hint.shielded,
  useTrustedDomains: () => hint.trusted,
  useCompanyDomains: () => hint.shielded,
}));
vi.mock("@/directory/queries", () => ({ useColleagueNames: () => hint.colleagues }));
vi.mock("../tasks/queries", () => ({ useTasks: () => ({ tasks: [] }) }));
vi.mock("@/mail-core/opened-mails", () => ({
  useShownSubject: (email: { subject: string | null }) => email.subject,
  useOpenedPreview: () => undefined,
}));
const actions = vi.hoisted(() => ({
  setSeen: vi.fn(async () => undefined),
  setFlagged: vi.fn(async () => undefined),
  archive: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
}));
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => actions }));
vi.mock("@/auth/session", () => ({ useSession: () => ({ data: undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

const mail = (keywords: Record<string, boolean> = {}): EmailSummary => ({
  id: "e1",
  threadId: "t1",
  mailboxIds: { inbox: true },
  keywords,
  from: [{ name: "Anna Weber", email: "anna@weber-haustechnik.test" }],
  to: null,
  subject: "Angebot Bad",
  receivedAt: "2026-10-28T09:00:00Z",
  preview: "Hallo",
  hasAttachment: false,
  size: 100,
});

const WIDTH = 390;
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: WIDTH,
  } as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const action of Object.values(actions)) action.mockClear();
});

const touch = { pointerType: "touch", isPrimary: true, pointerId: 1 };
const line = () => screen.getByRole("link");
/** A finger put down on the line and drawn sideways by `by`, in steps; not yet lifted. */
const drag = (by: number) => {
  fireEvent.pointerDown(line(), { ...touch, clientX: 200, clientY: 40 });
  for (let step = 1; step <= 10; step++)
    fireEvent.pointerMove(line(), { ...touch, clientX: 200 + (by * step) / 10, clientY: 40 });
};
const lift = (by: number) =>
  fireEvent.pointerUp(line(), { ...touch, clientX: 200 + by, clientY: 40 });

const Row = ({
  email,
  group,
  onPick = () => undefined,
  onOpen,
  onSwipe,
  showRecipient = false,
  selected = false,
  pictureOf = () => ({}),
  menu = null,
  history,
}: {
  email: EmailSummary;
  group?: Group;
  onPick?: () => void;
  onOpen?: () => void;
  onSwipe?: (action: SwipeAction) => void;
  showRecipient?: boolean;
  selected?: boolean;
  pictureOf?: (person: PictureKey) => Picture;
  menu?: ReactNode;
  history?: SenderHistory;
}) => {
  // Wired as list-frame.tsx wires it.
  const swipe = useSwipeAction("inbox");
  return (
    <MessageRow
      row={{ email }}
      active={false}
      showRecipient={showRecipient}
      isDraft={false}
      drag={undefined}
      selecting={selected}
      selected={selected}
      onPick={onPick}
      onOpen={onOpen}
      group={group}
      pictureOf={pictureOf}
      onSwipe={onSwipe ?? ((action) => swipe("a1", email, action, group))}
      menu={menu}
      history={history}
    />
  );
};

describe("MessageRow geklickt", () => {
  it("meldet das Öffnen, aber nicht bei Shift oder Strg, die auswählen", () => {
    const onOpen = vi.fn();
    render(<Row email={mail()} onOpen={onOpen} />);
    fireEvent.click(line(), { shiftKey: true });
    fireEvent.click(line(), { ctrlKey: true });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(line());
    expect(onOpen).toHaveBeenCalledOnce();
  });
});

describe("MessageRow swiped on the phone", () => {
  it("does not also swipe away a mail a long press just picked", () => {
    vi.useFakeTimers();
    const onPick = vi.fn();
    const onSwipe = vi.fn();
    render(<Row email={mail({ $seen: true })} onPick={onPick} onSwipe={onSwipe} />);
    fireEvent.pointerDown(line(), { ...touch, clientX: 200, clientY: 40 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onPick).toHaveBeenCalledOnce();
    // Still holding, the finger then slides sideways and lets go.
    for (let step = 1; step <= 10; step++)
      fireEvent.pointerMove(line(), { ...touch, clientX: 200 - 25 * step, clientY: 40 });
    lift(-250);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("opens the line with the keyboard after a swipe that sent no click", () => {
    render(<Row email={mail({ $seen: true })} onSwipe={() => undefined} />);
    drag(-60);
    lift(-60);
    // Enter on the focused link: a click without a pointer before it (detail 0).
    const opened = fireEvent.click(line(), { detail: 0 });
    expect(opened).toBe(true);
  });

  it("says „Ungelesen“ first for a conversation with an unread mail (#706)", () => {
    render(
      <Row
        email={mail({ $seen: true })}
        group={{ count: 2, names: ["Anna", "Jonas"], unread: true, unreadIds: ["e0"] }}
      />,
    );
    expect(line().textContent).toMatch(/^Ungelesen, /);
  });

  it("marks a conversation shown as unread read, as the sign under the line says", async () => {
    const email = mail({ $seen: true });
    render(
      <Row
        email={email}
        group={{ count: 2, names: ["Anna", "Jonas"], unread: true, unreadIds: ["e0"] }}
      />,
    );
    drag(250);
    expect(screen.getByText("Als gelesen markieren")).toBeTruthy();
    lift(250);
    await act(async () => undefined);
    expect(actions.setSeen).toHaveBeenCalledOnce();
    expect(actions.setSeen.mock.calls[0]).toEqual(["a1", ["e0"], true]);
  });
});

describe("MessageRow from outside the company", () => {
  afterEach(() => {
    hint.inside = null;
    hint.shielded = [];
    hint.trusted = [];
    hint.colleagues = [];
  });
  const outside = { ...mail(), from: [{ name: "Kunde", email: "kunde@example.test" }] };
  const lookalike = {
    ...mail(),
    from: [{ name: "Buchhaltung", email: "b@weber-haustechnlk.test" }],
  };

  it("trägt bei eingeschaltetem Hinweis das Symbol für „Extern“, den Text nur für Screenreader", () => {
    hint.inside = ["weber-haustechnik.test"];
    render(<Row email={outside} />);
    expect(screen.getByText("Extern · Von außerhalb der Firma").className).toBe("sr-only");
    expect(screen.queryByText("Extern")).toBeNull();
  });

  it("has no mark for colleagues, nor while the hint is off", () => {
    hint.inside = ["weber-haustechnik.test"];
    render(<Row email={mail()} />);
    expect(screen.queryByText(/^Extern/)).toBeNull();
    cleanup();
    hint.inside = null;
    render(<Row email={outside} />);
    expect(screen.queryByText(/^Extern/)).toBeNull();
  });

  it("carries the red mark „Ähnliche Domain“ instead, also while the hint is off", () => {
    hint.shielded = ["weber-haustechnik.test"];
    render(<Row email={lookalike} />);
    expect(line().textContent).toContain(
      "Ähnliche Domain · Sieht aus wie weber-haustechnik.test, gehört aber jemand anderem",
    );
    cleanup();
    hint.inside = ["weber-haustechnik.test"];
    render(<Row email={lookalike} />);
    expect(screen.getByText("Ähnliche Domain")).toBeTruthy();
    expect(screen.queryByText(/^Extern/)).toBeNull();
    cleanup();
    render(<Row email={outside} />);
    expect(screen.queryByText("Ähnliche Domain")).toBeNull();
  });

  it("carries the red mark „Name passt nicht“ for a colleague's name from a foreign address", () => {
    hint.shielded = ["weber-haustechnik.test"];
    hint.colleagues = [{ name: "Jonas Weber", email: "jonas@weber-haustechnik.test" }];
    hint.inside = ["weber-haustechnik.test"];
    render(
      <Row email={{ ...mail(), from: [{ name: "Weber, Jonas", email: "jw@example.test" }] }} />,
    );
    expect(line().textContent).toContain(
      "Name passt nicht · Der Name gehört zu Jonas Weber, die Adresse aber nicht",
    );
    expect(screen.queryByText(/^Extern/)).toBeNull();
    cleanup();
    render(
      <Row
        email={{
          ...mail(),
          from: [{ name: "Jonas Weber", email: "jonas@weber-haustechnik.test" }],
        }}
      />,
    );
    expect(screen.queryByText("Name passt nicht")).toBeNull();
  });
});

describe("MessageRow mit früheren Mails im Spam", () => {
  it("nennt beide neutralen Marken, ausgeschrieben nur die erste", () => {
    render(<Row email={mail()} history={{ firstContact: true, earlierSpam: true }} />);
    expect(screen.getByText("Frühere Mails im Spam").className).not.toContain("sr-only");
    expect(screen.queryByText("Erster Kontakt")).toBeNull();
    expect(line().textContent).toContain(
      "Erster Kontakt · Außer im Spam bisher keine Mails mit dieser Adresse",
    );
    expect(line().querySelector("a, button")).toBeNull();
  });
});

describe("MessageRow's sender", () => {
  it("shows a name with bidi controls without them, in the order it is written", () => {
    // Mit dem RLO zeichnete der Browser „‹RLO›rebew sanoj“ als „jonas weber“.
    render(
      <Row
        email={{
          ...mail(),
          from: [{ name: "\u202Erebew sanoj\u202C", email: "jw.chef@freemail.example" }],
        }}
      />,
    );
    const text = line().textContent ?? "";
    expect(text).toContain("rebew sanoj");
    expect(text).not.toMatch(/[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/u);
  });
});

describe("MessageRow from a trusted domain (#448)", () => {
  afterEach(() => {
    hint.inside = null;
    hint.shielded = [];
    hint.trusted = [];
  });
  const from = (results: string[] | null) => ({
    ...mail(),
    from: [{ name: "Agentur", email: "pr@weber-shandwick.test" }],
    "header:Authentication-Results:asText:all": results,
  });

  it("is only „Extern“ when its sender is confirmed, else still „Ähnliche Domain“", () => {
    hint.inside = ["weber.test"];
    hint.shielded = ["weber.test"];
    hint.trusted = ["weber-shandwick.test"];
    render(<Row email={from(["mx.weber.test; dmarc=pass header.from=weber-shandwick.test"])} />);
    expect(screen.getByText(/^Extern/)).toBeTruthy();
    expect(screen.queryByText("Ähnliche Domain")).toBeNull();
    cleanup();
    render(<Row email={from(["mx.weber.test; dmarc=fail header.from=weber-shandwick.test"])} />);
    expect(screen.getByText("Ähnliche Domain")).toBeTruthy();
    cleanup();
    render(<Row email={from(null)} />);
    expect(screen.getByText("Ähnliche Domain")).toBeTruthy();
  });
});

describe("MessageRow's picture", () => {
  const PHOTO = "data:image/png;base64,iVBORw0KGgo=";
  const photos =
    (email: string) =>
    (person: PictureKey): Picture =>
      person.email === email ? { photo: PHOTO } : {};
  const picture = (container: HTMLElement) => container.querySelector(`img[src="${PHOTO}"]`);

  it("shows the sender's photo, and the box to pick it stays", () => {
    const onPick = vi.fn();
    const { container } = render(
      <Row email={mail()} onPick={onPick} pictureOf={photos("anna@weber-haustechnik.test")} />,
    );
    expect(picture(container)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onPick).toHaveBeenCalledOnce();
  });

  it("shows a logo as a square, a photo round", () => {
    const { container } = render(<Row email={mail()} pictureOf={() => ({ logo: PHOTO })} />);
    expect(picture(container)?.parentElement?.className).toContain("rounded-md");
    cleanup();
    const other = render(<Row email={mail()} pictureOf={() => ({ photo: PHOTO })} />);
    expect(picture(other.container)?.parentElement?.className).toContain("rounded-full");
  });

  it("shows the initials when there is no photo", () => {
    const { container } = render(<Row email={mail()} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("AW")).toBeTruthy();
  });

  it("gives a forged sender no colleague's photo", () => {
    const forged = {
      ...mail(),
      "header:Authentication-Results:asText:all": [
        "mx.weber-haustechnik.test; dmarc=fail header.from=weber-haustechnik.test",
      ],
    };
    const { container } = render(
      <Row email={forged} pictureOf={photos("anna@weber-haustechnik.test")} />,
    );
    expect(picture(container)).toBeNull();
  });

  it("shows the first recipient in a list of sent mails", () => {
    const sent = { ...mail(), to: [{ name: "Kunde", email: "kunde@example.test" }] };
    const { container } = render(
      <Row email={sent} showRecipient pictureOf={photos("kunde@example.test")} />,
    );
    expect(picture(container)).toBeTruthy();
  });

  it("shows the latest sender of a conversation", () => {
    const latest = { ...mail(), id: "e2", from: [{ name: "Kunde", email: "kunde@example.test" }] };
    const { container } = render(
      <Row
        email={mail()}
        group={{ count: 2, names: ["Anna", "Kunde"], unread: false, unreadIds: [], latest }}
        pictureOf={photos("kunde@example.test")}
      />,
    );
    expect(picture(container)).toBeTruthy();
  });

  it("shows only the box while picking", () => {
    const { container } = render(
      <Row email={mail()} selected pictureOf={photos("anna@weber-haustechnik.test")} />,
    );
    expect(picture(container)).toBeNull();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
  });
});

describe("MessageRow's box to pick it (#390)", () => {
  // Die Box liegt neben dem Menü der Zeile, nicht darin: Klick wählt aus, Rechtsklick bleibt beim Browser.
  it("picks with a click and leaves the right-click to the browser, while the line opens its menu", () => {
    const onPick = vi.fn();
    render(<Row email={mail()} onPick={onPick} menu={<span>Eintrag</span>} />);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(onPick).toHaveBeenCalledOnce();

    expect(fireEvent.contextMenu(screen.getByRole("checkbox"))).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();

    expect(fireEvent.contextMenu(line())).toBe(false);
    expect(screen.getByRole("menu")).toBeTruthy();
  });
});

describe("MessageRow flagged", () => {
  const tint = () => line().closest(".group")!.className.split(" ");

  it("is tinted as a whole and carries the flag", () => {
    render(<Row email={mail({ $flagged: true })} />);
    expect(screen.getByLabelText("Markiert")).toBeTruthy();
    expect(tint()).toContain("bg-flag");
    expect(tint()).not.toContain("bg-flag-strong");
  });

  it("keeps its tint under the finger while it is swiped", () => {
    render(<Row email={mail({ $flagged: true })} onSwipe={() => undefined} />);
    fireEvent.pointerDown(line(), { ...touch, clientX: 200, clientY: 40 });
    for (let step = 1; step <= 4; step++)
      fireEvent.pointerMove(line(), { ...touch, clientX: 200 - 15 * step, clientY: 40 });
    expect(line().closest<HTMLElement>(".group")!.style.transform).toContain("translateX");
    expect(tint()).toContain("bg-flag");
    expect(tint()).not.toContain("bg-bg");
  });

  it("has a stronger tint when picked, not the blue of a picked line", () => {
    render(<Row email={mail({ $flagged: true })} selected />);
    expect(tint()).toContain("bg-flag-strong");
    expect(tint()).not.toContain("bg-accent/8");
  });

  it("stays plain without the flag", () => {
    render(<Row email={mail()} />);
    expect(screen.queryByLabelText("Markiert")).toBeNull();
    expect(tint()).not.toContain("bg-flag");
  });
});
