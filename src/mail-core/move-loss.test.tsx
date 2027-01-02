/** Was ein Verschieben in ein anderes Postfach verlöre, gefragt am Server, nicht am Zwischenspeicher. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { ASSIGNMENT_NAMESPACE } from "@/lib/assignment";
import { useMailActions } from "./actions";

const server = vi.hoisted(() => ({ maySetMetadata: false, asked: [] as string[] }));
vi.mock("@/auth/auth", () => ({
  useClient: () => ({
    call: async (name: string, { accountId }: { accountId: string }) => {
      server.asked.push(`${name} ${accountId}`);
      const { maySetMetadata } = server;
      return name === "Mailbox/get"
        ? { list: [{ id: "in", myRights: { mayAddItems: true, maySetMetadata } }] }
        : { list: [{ id: "m1", metadata: { [ASSIGNMENT_NAMESPACE]: { assignee: "anna" } } }] };
    },
  }),
}));
vi.mock("@/directory/queries", () => ({ useMe: () => "jonas" }));

const lossTo = (accountId: string) => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(useMailActions, { wrapper });
  return result.current.lossOnMove("info", ["m1"], { accountId, mailboxId: "in" });
};

beforeEach(() => {
  server.maySetMetadata = false;
  server.asked = [];
});

it("nennt die Zuweisung, wo dem Ziel das Recht fehlt", async () => {
  expect(await lossTo("sandra")).toMatchObject({ assignment: true, notes: false });
  expect(server.asked.sort()).toEqual(["Email/get info", "Mailbox/get sandra"]);
});

it("nennt nichts, wo das Ziel das Recht hat", async () => {
  server.maySetMetadata = true;
  expect(await lossTo("sandra")).toBeNull();
});

it("fragt im selben Postfach gar nicht erst", async () => {
  expect(await lossTo("info")).toBeNull();
  expect(server.asked).toEqual([]);
});
