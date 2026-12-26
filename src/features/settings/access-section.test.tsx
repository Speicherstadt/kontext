import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessSection } from "./access-section";

const mocks = vi.hoisted(() => ({
  documents: true,
  /** Wie viele andere Browser angemeldet sind; `null`, solange die Liste fehlt. */
  others: 1 as number | null,
  /** Wie viele der Server beendet, wenn die Liste inzwischen nicht mehr stimmt. */
  ended: null as number | null,
  shown: [] as string[],
}));

const device = (id: string, browser: string, current: boolean) => ({
  id,
  browser,
  system: "Windows",
  ip: null,
  since: "2026-12-03T09:20:11Z",
  lastActive: "2026-12-03T09:20:11Z",
  current,
});

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("./access-api", () => {
  const change = () => ({ isPending: false, mutate: vi.fn() });
  const signOutOthers = (
    _: undefined,
    { onSuccess }: { onSuccess: (result: { ended: number }) => void },
  ) => onSuccess({ ended: mocks.ended ?? mocks.others ?? 0 });
  return {
    useDevices: () => ({
      data:
        mocks.others === null
          ? undefined
          : [device("s1", "Firefox", true), device("s2", "Edge", false)].slice(0, 1 + mocks.others),
    }),
    useSignOutDevice: change,
    useSignOutOthers: () => ({ isPending: false, mutate: signOutOthers }),
    usePrograms: () => ({ data: [] }),
    useEndProgram: change,
  };
});
vi.mock("./app-passwords-api", () => ({ useAppPasswords: () => ({ data: [] }) }));
vi.mock("./mail-app-passwords-card", () => ({
  useMailAppPasswords: () => ({ data: [] }),
  MailAppPasswordRow: () => null,
}));
vi.mock("./app-passwords-card", () => ({ AppPasswordRow: () => null }));
vi.mock("@/features/agents/agents-section", () => ({ AgentConnection: () => null }));
vi.mock("@/features/agents/api", () => ({ useConnections: () => ({ data: [] }) }));
vi.mock("@/external-accounts/queries", () => ({ useExternalAccounts: () => ({ data: null }) }));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ show: (text: string) => mocks.shown.push(text) }),
}));
vi.mock("@/features/documents/queries", () => ({
  useDocumentsConnected: () => mocks.documents,
}));

/** Die Rückfragen vor dem Abmelden: eines Browsers und aller anderen. */
const questions = () => {
  render(<AccessSection />);
  const list = screen.getByRole("list", { name: "Angemeldete Browser" });
  fireEvent.click(within(list).getByRole("button", { name: "Abmelden" }));
  fireEvent.click(screen.getByRole("button", { name: "Alle anderen abmelden" }));
  return ["Edge auf Windows abmelden?", "Alle anderen Browser abmelden?"].map(
    (question) => screen.getByText(question, { exact: false }).textContent,
  );
};

const signOutOthers = () => screen.queryByRole("button", { name: "Alle anderen abmelden" });

/** Klickt „Alle anderen abmelden“, bestätigt und gibt Rückfrage und Rückmeldung zurück. */
const askedAndShown = () => {
  render(<AccessSection />);
  fireEvent.click(signOutOthers() as HTMLElement);
  const confirm = screen.getByRole("button", { name: "Ja, weiter" });
  const question = confirm.parentElement?.previousElementSibling?.textContent;
  fireEvent.click(confirm);
  return { question, shown: mocks.shown };
};

afterEach(() => {
  cleanup();
  Object.assign(mocks, { documents: true, others: 1, ended: null, shown: [] });
});

describe("Rückfrage vor dem Abmelden eines anderen Browsers", () => {
  it("nennt Dokumente, wenn Kontext dort anmeldet", () => {
    mocks.documents = true;
    expect(questions()).toEqual([
      "Edge auf Windows abmelden? In Dokumente werden Sie dabei überall abgemeldet, auch hier.",
      "Alle anderen Browser abmelden? In Dokumente werden Sie dabei überall abgemeldet, auch hier.",
    ]);
  });

  it("nennt Dokumente sonst nicht", () => {
    mocks.documents = false;
    expect(questions()).toEqual(["Edge auf Windows abmelden?", "Alle anderen Browser abmelden?"]);
  });
});

describe("Alle anderen abmelden", () => {
  it("meldet, wie viele Browser abgemeldet sind", () => {
    expect(askedAndShown().shown).toEqual(["1 abgemeldet"]);
  });

  it("nennt ohne andere Browser nur Dokumente", () => {
    mocks.others = 0;
    expect(askedAndShown()).toEqual({
      question: "In Dokumente überall abmelden, auch hier?",
      shown: ["Sie werden in Dokumente überall abgemeldet"],
    });
  });

  it.each([
    ["andere dazukamen", true, 0, 1, "1 abgemeldet"],
    ["keine anderen mehr da sind", true, 1, 0, "Sie werden in Dokumente überall abgemeldet"],
    ["keine anderen mehr da sind, ohne Dokumente", false, 1, 0, "0 abgemeldet"],
  ])(
    "meldet, was der Server beendet hat, wenn inzwischen %s",
    (_, documents, others, ended, text) => {
      Object.assign(mocks, { documents, others, ended });
      expect(askedAndShown().shown).toEqual([text]);
    },
  );

  it("nennt auch die Browser, solange die Liste fehlt", () => {
    mocks.others = null;
    expect(askedAndShown().question).toBe(
      "Alle anderen Browser abmelden? In Dokumente werden Sie dabei überall abgemeldet, auch hier.",
    );
  });

  it.each([0, null])("fehlt ohne Dokumente, wenn es keinen anderen gibt (%s)", (others) => {
    Object.assign(mocks, { documents: false, others });
    render(<AccessSection />);
    expect(signOutOthers()).toBeNull();
  });
});
