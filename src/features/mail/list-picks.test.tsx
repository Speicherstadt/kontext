import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import type { Row } from "./list-frame";
import { useListPicks } from "./list-picks";

const rowsOf = (...ids: string[]): Row[] => ids.map((id) => ({ email: { id } as EmailSummary }));
const rows = rowsOf("1", "2", "3", "4", "5");

type Props = { open?: string; rows: Row[] };

const setup = (open?: string) => {
  const initialProps: Props = { open, rows };
  const hook = renderHook(
    (props: Props) => useListPicks(props.rows, () => "a", "inbox", { email: props.open }),
    { initialProps },
  );
  return {
    pick: (id: string, shift = false) => act(() => hook.result.current.pick(`a/${id}`, shift)),
    reopen: (id: string) => act(() => hook.result.current.opened(`a/${id}`)),
    show: (props: { open?: string; rows?: Row[] }) => hook.rerender({ rows, ...props }),
    clear: () => act(() => hook.result.current.clear()),
    picked: () => hook.result.current.picked.map(({ email }) => email.id).join(),
  };
};

describe("Shift-Klick in der Mailliste", () => {
  it("nimmt die offene Mail als Anfang des Bereichs mit", () => {
    const list = setup("2");
    list.pick("4", true);
    expect(list.picked()).toBe("2,3,4");
  });

  it("beginnt bei der zuletzt gewählten Mail, solange dieselbe Mail offen ist", () => {
    const list = setup("1");
    list.pick("3");
    list.pick("5", true);
    expect(list.picked()).toBe("3,4,5");
  });

  it("beginnt bei der offenen Mail, wenn sie nach dem Wählen geöffnet wurde", () => {
    const list = setup();
    list.pick("1");
    list.show({ open: "3" });
    list.pick("4", true);
    expect(list.picked()).toBe("1,3,4");
  });

  it("beginnt bei der offenen Mail, wenn sie nach dem Wählen erneut angeklickt wurde", () => {
    const list = setup("1");
    list.pick("4");
    list.reopen("1");
    list.pick("2", true);
    expect(list.picked()).toBe("1,2,4");
  });

  it("beginnt nach dem Aufheben der Auswahl wieder bei der offenen Mail", () => {
    const list = setup("2");
    list.pick("5");
    list.clear();
    list.pick("3", true);
    expect(list.picked()).toBe("2,3");
  });

  it("nimmt die offene Mail, wenn die zuletzt gewählte nicht mehr in der Liste ist", () => {
    const list = setup("2");
    list.pick("1");
    list.show({ open: "2", rows: rows.slice(1) });
    list.pick("4", true);
    expect(list.picked()).toBe("2,3,4");
  });

  it("wählt ohne offene und ohne gewählte Mail nur die geklickte", () => {
    const list = setup();
    list.pick("4", true);
    expect(list.picked()).toBe("4");
  });
});
