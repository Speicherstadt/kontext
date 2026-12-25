import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import type { Row } from "./list-frame";
import { useListKeys, useListPicks } from "./list-picks";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
afterEach(cleanup);

const rowsOf = (...ids: string[]): Row[] => ids.map((id) => ({ email: { id } as EmailSummary }));
const rows = rowsOf("1", "2", "3", "4", "5");

type Props = { open?: string; rows: Row[] };

const setup = (open?: string) => {
  const initialProps: Props = { open, rows };
  const hook = renderHook(
    (props: Props) => useListPicks(props.rows, () => "a", "inbox", props.open && `a/${props.open}`),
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

  it("beginnt bei der gewählten Mail, auch wenn die offene erst danach nachgeladen wird", () => {
    const list = setup("4");
    list.show({ open: "4", rows: rows.slice(0, 3) });
    list.pick("2");
    list.show({ open: "4" });
    list.pick("5", true);
    expect(list.picked()).toBe("2,3,4,5");
  });

  it("wählt ohne offene und ohne gewählte Mail nur die geklickte", () => {
    const list = setup();
    list.pick("4", true);
    expect(list.picked()).toBe("4");
  });
});

type ListProps = { open: string; from?: string; onOpen?: (row: Row) => void };

/** `from`: die zuletzt gewählte oder geöffnete Mail, von der es weitergeht. */
const List = ({ open, from = open, onOpen }: ListProps) => {
  const scroller = { current: null as HTMLDivElement | null };
  useListKeys({
    rows,
    from: rows.findIndex(({ email }) => email.id === from),
    search: { email: open },
    isDraft: false,
    virtualizer: {
      scrollToIndex: () => undefined,
      get scrollElement() {
        return scroller.current;
      },
    } as never,
    onSearch: () => undefined,
    pickOpen: () => undefined,
    onOpen: onOpen ?? (() => undefined),
  });
  return (
    <>
      <div ref={scroller}>
        {rows.map(({ email }, index) => (
          <div key={email.id} data-index={index}>
            <input type="checkbox" aria-label={`Kästchen ${email.id}`} />
            <a href="/mail">Mail {email.id}</a>
          </div>
        ))}
      </div>
      <button type="button">Antworten</button>
    </>
  );
};

describe("j und k in der Mailliste", () => {
  const link = (id: string) => screen.getByRole("link", { name: `Mail ${id}` });

  it("nehmen den Fokus aus der Zeile der offenen Mail mit", () => {
    render(<List open="2" />);
    link("2").focus();
    fireEvent.keyDown(link("2"), { key: "j" });
    expect(document.activeElement).toBe(link("3"));
    fireEvent.keyDown(link("3"), { key: "k" });
    expect(document.activeElement).toBe(link("1"));
  });

  it("gehen von der angekreuzten Mail aus, solange der Fokus auf ihrem Kästchen steht", () => {
    render(<List open="2" from="4" />);
    const box = screen.getByRole("checkbox", { name: "Kästchen 4" });
    box.focus();
    fireEvent.keyDown(box, { key: "j" });
    expect(document.activeElement).toBe(link("5"));
  });

  it("melden die Mail, zu der sie gehen, damit ein Bereich dort beginnen kann", () => {
    const onOpen = vi.fn();
    render(<List open="2" onOpen={onOpen} />);
    fireEvent.keyDown(document.body, { key: "j" });
    fireEvent.keyDown(document.body, { key: "k" });
    expect(onOpen.mock.calls.map(([row]) => row.email.id)).toEqual(["3", "1"]);
  });

  it("lassen den Fokus, wo er außerhalb der Liste steht", () => {
    render(<List open="2" />);
    const reply = screen.getByRole("button", { name: "Antworten" });
    reply.focus();
    fireEvent.keyDown(reply, { key: "j" });
    expect(document.activeElement).toBe(reply);
  });
});
