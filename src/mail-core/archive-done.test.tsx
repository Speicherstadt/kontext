/** Archivieren hakt ab, was mir zugewiesen ist, und „Rückgängig“ nimmt beides zurück. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { handleRequest } from "@/demo/jmap";
import { createStore } from "@/demo/store";
import type { EmailSummary } from "@/jmap/types";
import { ASSIGNMENT_NAMESPACE, type Assignment, assignmentOf } from "@/lib/assignment";
import { useMailActions } from "@/mail-core/actions";

const store = vi.hoisted(() => ({ current: null as unknown }));
/** Das Recht zum Zuweisen; der Demo-Server gibt sonst immer alle Rechte. */
const rights = vi.hoisted(() => ({ maySetMetadata: true }));
vi.mock("@/auth/auth", () => ({
  useClient: () => ({
    call: async (name: string, args: Record<string, unknown>) => {
      const { methodResponses } = await handleRequest(
        store.current as Parameters<typeof handleRequest>[0],
        { methodCalls: [[name, args, "0"]] },
      );
      const answer = methodResponses[0]![1] as { list?: { myRights?: object }[] };
      if (name !== "Mailbox/get") return answer;
      const list = answer.list!.map((box) => ({
        ...box,
        myRights: { ...box.myRights, ...rights },
      }));
      return { ...answer, list };
    },
  }),
}));
vi.mock("@/directory/queries", () => ({ useMe: () => "jonas" }));

/** Zwei Mails in info@, die erste mit dieser Zuweisung. */
const setup = (
  assignee: string | null,
  { mayAssign = true, state }: { mayAssign?: boolean; state?: "done" } = {},
) => {
  const seeded = { ...createStore(), user: "jonas" };
  store.current = seeded;
  const [first, second] = [...seeded.emails.values()].filter(
    (mail) => mail.mailboxIds["info-inbox"],
  );
  const metadata = assignee ? { [ASSIGNMENT_NAMESPACE]: { assignee, state } } : {};
  seeded.emails.set(first!.id, { ...first!, metadata });
  rights.maySetMetadata = mayAssign;
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(useMailActions, { wrapper });
  const stored = (id: string) => seeded.emails.get(id)!;
  return {
    ids: [first!.id, second!.id],
    archive: () => act(() => result.current.archive("info", [first!.id, second!.id], "info-inbox")),
    move: (from: string, mailboxId: string) =>
      act(() =>
        result.current.moveTo("info", [stored(first!.id) as unknown as EmailSummary], from, {
          accountId: "info",
          mailboxId,
        }),
      ),
    archiveId: [...seeded.mailboxes.values()].find(
      (box) => box.accountId === "info" && box.role === "archive",
    )!.id,
    actions: () => result.current,
    assignment: (id = first!.id): Assignment => assignmentOf(stored(id) as never),
    inInbox: (id = first!.id) => Boolean(stored(id).mailboxIds["info-inbox"]),
  };
};

describe("Archivieren im gemeinsamen Postfach", () => {
  it("hakt ab, was mir zugewiesen ist, und lässt andere Mails ohne Zuweisung", async () => {
    const { archive, assignment, inInbox, ids } = setup("jonas");
    await archive();
    expect(inInbox()).toBe(false);
    expect(assignment()).toEqual({ assignee: "jonas", done: true });
    expect(assignment(ids[1])).toEqual({ assignee: null, done: false });
  });

  it("nimmt mit „Rückgängig“ beides zurück", async () => {
    const { archive, actions, assignment, inInbox } = setup("jonas");
    const move = await archive();
    await act(() => actions().undoMove(move));
    expect(inInbox()).toBe(true);
    expect(assignment()).toEqual({ assignee: "jonas", done: false });
  });

  it("überschreibt mit „Rückgängig“ keine Zuweisung, die danach kam", async () => {
    const { archive, actions, assignment, inInbox, ids } = setup("jonas");
    const move = await archive();
    await act(() => actions().assign("info", ids[0]!, { assignee: "anna", done: false }));
    await act(() => actions().undoMove(move));
    expect(inInbox()).toBe(true);
    expect(assignment()).toEqual({ assignee: "anna", done: false });
  });

  it("gibt mit „Rückgängig“ nicht mir zurück, was erledigt an jemand anderen ging", async () => {
    const { archive, actions, assignment, ids } = setup("jonas");
    const move = await archive();
    await act(() => actions().assign("info", ids[0]!, { assignee: "anna", done: true }));
    await act(() => actions().undoMove(move));
    expect(assignment()).toEqual({ assignee: "anna", done: true });
  });

  it("lässt offen, was Kollegen zugewiesen ist", async () => {
    const { archive, assignment } = setup("anna");
    await archive();
    expect(assignment()).toEqual({ assignee: "anna", done: false });
  });

  it("öffnet mit „Rückgängig“ nicht, was schon vorher erledigt war", async () => {
    const { archive, actions, assignment } = setup("jonas", { state: "done" });
    const move = await archive();
    await act(() => actions().undoMove(move));
    expect(assignment()).toEqual({ assignee: "jonas", done: true });
  });

  it("schreibt im eigenen Postfach keine Zuweisung, dort gibt es kein „Erledigt“", async () => {
    const { actions, assignment, ids } = setup("jonas");
    const own = { accountId: "jonas", mailboxIds: { "jonas-inbox": true } };
    const { emails } = store.current as ReturnType<typeof createStore>;
    emails.set(ids[0]!, { ...emails.get(ids[0]!)!, ...own });
    const move = await act(() => actions().archive("jonas", [ids[0]!], "jonas-inbox"));
    expect(assignment()).toEqual({ assignee: "jonas", done: false });
    expect(move).not.toHaveProperty("assignments");
  });

  it("hakt nur beim Archivieren ab, nicht im Papierkorb", async () => {
    const { actions, assignment, ids } = setup("jonas");
    await act(() => actions().remove("info", ids, "info-inbox"));
    expect(assignment()).toEqual({ assignee: "jonas", done: false });
  });

  it("hakt auch beim Verschieben in einen anderen Ordner nichts ab, etwa nach Spam", async () => {
    const { move, assignment, inInbox } = setup("jonas");
    const moved = await move("info-inbox", "info-junk");
    expect(inInbox()).toBe(false);
    expect(assignment()).toEqual({ assignee: "jonas", done: false });
    expect(moved?.assignments).toBeUndefined();
  });

  it("hakt auch ab, was man ins Archiv verschiebt oder zieht", async () => {
    const { move, assignment, archiveId } = setup("jonas");
    const moved = await move("info-inbox", archiveId);
    expect(assignment()).toEqual({ assignee: "jonas", done: true });
    expect(moved).toHaveProperty("assignments");
  });

  it("hakt nichts ab, wenn „Rückgängig“ eine Mail zurück ins Archiv bringt", async () => {
    const { archive, move, actions, assignment, inInbox, ids, archiveId } = setup("jonas");
    await archive();
    await act(() => actions().assign("info", ids[0]!, { assignee: "jonas", done: false }));
    const out = await move(archiveId, "info-inbox");
    expect(inInbox()).toBe(true);
    await act(() => actions().undoMove(out!));
    expect(inInbox()).toBe(false);
    expect(assignment()).toEqual({ assignee: "jonas", done: false });
  });

  // Der Hinweis sagt „Archiviert und erledigt“, sobald die Verschiebung Zuweisungen nennt.
  it("nennt in der Antwort keine Zuweisungen, wo es nichts abhakt", async () => {
    expect(await setup("anna").archive()).not.toHaveProperty("assignments");
  });

  it("lässt die Zuweisung offen, wenn aus der Mail eine Aufgabe wird, auch nach „Rückgängig“", async () => {
    const { actions, assignment, inInbox, ids } = setup("jonas");
    const move = await act(() =>
      actions().archive("info", ids, "info-inbox", { keepAssigned: true }),
    );
    expect(inInbox()).toBe(false);
    expect(assignment()).toEqual({ assignee: "jonas", done: false });
    expect(move).not.toHaveProperty("assignments");
    await act(() => actions().undoMove(move));
    expect(inInbox()).toBe(true);
    expect(assignment()).toEqual({ assignee: "jonas", done: false });
  });

  it("archiviert ohne das Recht zum Zuweisen, ohne abzuhaken", async () => {
    const { archive, assignment, inInbox } = setup("jonas", { mayAssign: false });
    await archive();
    expect(inInbox()).toBe(false);
    expect(assignment()).toEqual({ assignee: "jonas", done: false });
  });
});
