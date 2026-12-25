import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mailReaders } from "@/mail-core/mail-readers";
import { ReadersNote } from "./readers";

vi.mock("@/account/queries", () => ({ usePersonalAccountId: () => "jonas" }));
vi.mock("./assignment", () => ({ usePeople: () => ({ nameOf: () => "Anna Weber" }) }));
vi.mock("./queries", () => ({ useMailAccounts: () => [] }));

afterEach(() => {
  cleanup();
  mailReaders.set({});
});

it("meldet Screenreadern, wenn jemand während des Lesens zu antworten beginnt", () => {
  render(<ReadersNote accountId="info" email={{ id: "m1", threadId: "t1" }} />);
  // Vorgelesen wird nur, was sich in einem Bereich ändert, den es schon vorher gab.
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("");
  act(() =>
    mailReaders.set({
      info: {
        seq: 1,
        readers: [{ memberId: "anna", emailId: "m1", threadId: "t1", state: "reply" }],
      },
    }),
  );
  expect(status.textContent).toBe("Anna Weber antwortet gerade");
});
