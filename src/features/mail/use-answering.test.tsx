import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { EmailDetail } from "@/jmap/types";
import { m } from "@/paraglide/messages";
import { useAnswering } from "./use-answering";

const stub = vi.hoisted(() => ({ replying: ["anna"] as string[] }));
vi.mock("./readers", () => ({
  useOthers: () => stub,
  useOthersText: () => () => ({ replying: stub.replying.length ? "Anna antwortet" : "" }),
  useReading: () => {},
}));

const mail = { id: "m1", threadId: "t1" } as EmailDetail;
const discard = vi.fn(async () => {});
const Reply = () => {
  useAnswering({ accountId: "info", mode: "reply" }, mail, discard);
  return null;
};
const app = (writing: boolean) => (
  <StrictMode>
    <ConfirmProvider>{writing ? <Reply /> : null}</ConfirmProvider>
  </StrictMode>
);
const question = () => screen.queryByRole("alertdialog");
const settled = () => act(async () => {});

describe("useAnswering", () => {
  afterEach(() => {
    cleanup();
    discard.mockClear();
    stub.replying = ["anna"];
  });

  it("fragt einmal; „Trotzdem antworten“ behält die Antwort", async () => {
    const { rerender } = render(app(true));
    fireEvent.click(screen.getByRole("button", { name: m.mail_replying_action() }));
    await settled();
    rerender(app(true));
    expect(question()).toBeNull();
    expect(discard).not.toHaveBeenCalled();
  });

  it("verwirft bei „Abbrechen“", async () => {
    render(app(true));
    fireEvent.click(screen.getByRole("button", { name: m.common_cancel() }));
    await settled();
    expect(discard).toHaveBeenCalledTimes(1);
  });

  it("fragt nicht mehr, wer später dazukommt", async () => {
    stub.replying = [];
    const { rerender } = render(app(true));
    stub.replying = ["anna"];
    rerender(app(true));
    await settled();
    expect(question()).toBeNull();
  });

  it("nimmt die Frage mit, wenn man das Formular mit „Zurück“ verlässt", async () => {
    const { rerender } = render(app(true));
    expect(question()).not.toBeNull();
    rerender(app(false));
    await settled();
    expect(question()).toBeNull();
    // Das Formular ist schon weg: Es gibt nichts zu verwerfen.
    expect(discard).not.toHaveBeenCalled();
  });
});
