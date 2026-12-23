import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import { principalName } from "@/jmap/principals";
import { m } from "@/paraglide/messages";
import { ShareDialog } from "./share-dialog";

const anna = { id: "p1", name: "anna", email: "anna@weber.test", description: "Anna Weber" };
vi.mock("@/directory/queries", () => ({
  useColleagues: () => ({ colleagues: [anna], isPending: false }),
}));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));

afterEach(cleanup);

describe("Kalender teilen", () => {
  it("beschreibt die Auswahl für alle und die Verfügbarkeit durch ihre Hinweise", () => {
    render(
      <ShareDialog
        open
        onOpenChange={vi.fn()}
        title="Baustellen"
        kind="calendar"
        hint="Lesen oder Bearbeiten"
        shareWith={null}
        onSave={vi.fn(async () => undefined)}
      />,
    );
    screen.getByRole("combobox", {
      name: m.sharing_everyone(),
      description: m.sharing_everyone_hint(),
    });
    screen.getByRole("checkbox", {
      name: m.sharing_include_availability(),
      description: m.sharing_include_availability_hint(),
    });
    // Die Zeile einer Person bleibt, wie sie war: Name statt Hinweis.
    screen.getByRole("combobox", { name: principalName(anna as never) });
  });
});
