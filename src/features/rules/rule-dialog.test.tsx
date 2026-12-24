import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import { newRule } from "@/lib/rules";
import { m } from "@/paraglide/messages";
import type { RulesStore } from "./queries";
import { RuleDialog } from "./rule-dialog";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

afterEach(cleanup);

const store: RulesStore = {
  rules: [],
  folders: [],
  categories: [],
  save: async () => undefined,
  apply: async () => 0,
  saving: false,
};

describe("Regeldialog", () => {
  it("beschreibt „Auch auf vorhandene anwenden“ durch den Hinweis, nicht durch den Namen", () => {
    render(<RuleDialog store={store} initial={newRule("r1")} onClose={() => undefined} />);
    screen.getByRole("checkbox", {
      name: m.rules_apply_existing(),
      description: m.rules_apply_hint(),
    });
  });

  it("beschreibt die Adresse zum Weiterleiten, sobald das Weiterleiten an ist", () => {
    render(<RuleDialog store={store} initial={newRule("r1")} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("checkbox", { name: m.rules_action_forward() }));
    screen.getByRole("textbox", {
      name: m.rules_forward_address(),
      description: m.rules_action_forward_hint(),
    });
  });
});
