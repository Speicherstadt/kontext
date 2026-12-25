import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ListHeading, UnreadText } from "./list-heading";

afterEach(cleanup);

const head = (unread: number) => (
  <>
    <ListHeading title="Posteingang" unread={unread} />
    <UnreadText count={unread} />
  </>
);

it("zeigt im Abzeichen bis 99 die Zahl, darüber „99+“; der Text nennt immer die ganze Zahl", () => {
  const { rerender } = render(head(99));
  expect(screen.getByText("99")).toBeTruthy();
  rerender(head(100));
  expect(screen.getByText("99+")).toBeTruthy();
  expect(screen.getByText("100 ungelesen")).toBeTruthy();
});

it("lässt Screenreader nur den Text vorlesen, nicht noch die Zahl des Abzeichens", () => {
  render(head(7));
  expect(screen.getByText("7").closest("[aria-hidden='true']")).toBeTruthy();
  expect(screen.getByText("7 ungelesen").closest("[aria-hidden='true']")).toBeNull();
  expect(screen.getByRole("heading", { name: "Posteingang" })).toBeTruthy();
});

it("zeigt ohne Ungelesene nur den Titel", () => {
  const { container } = render(head(0));
  expect(container.textContent).toBe("Posteingang");
});
