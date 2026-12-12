/**
 * Indenting in the mail editor. In a list the item moves a level in or out; any other paragraph
 * gets a left margin in steps of 40 px, as Gmail and Outlook indent, written inline because mail
 * programs drop a <style> block. Before this the buttons only worked in lists and did nothing
 * everywhere else.
 */
import { type CommandProps, Extension } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    indent: {
      indent: () => ReturnType;
      outdent: () => ReturnType;
    };
  }
}

const STEP = 40;
const MAX = 8;
const TYPES = ["paragraph", "heading"];

/** A margin from a mail (px, or pt from Outlook) in steps; anything else is no indent. */
export const indentOf = (margin: string) => {
  const match = /^([\d.]+)(px|pt)$/.exec(margin.trim());
  if (!match) return 0;
  const px = Number(match[1]) * (match[2] === "pt" ? 4 / 3 : 1);
  return Math.min(MAX, Math.round(px / STEP));
};

type Shift = { pos: number; attrs: Record<string, unknown> };

/**
 * Die Absätze der Auswahl, die sich um `by` Stufen verschieben lassen, mit ihren neuen Attributen;
 * die in einer Liste bleiben, wie sie sind. nodesBetween kennt nur Rückrufe, daher sammelt push
 * in das lokale Ergebnis-Array.
 */
const shiftsIn = ({ doc, selection }: CommandProps["state"], by: number): Shift[] => {
  const shifts: Shift[] = [];
  doc.nodesBetween(selection.from, selection.to, (node, pos, parent) => {
    if (!TYPES.includes(node.type.name)) return true;
    if (parent?.type.name === "listItem") return false;
    const indent = Math.max(0, Math.min(MAX, (node.attrs.indent as number) + by));
    if (indent !== node.attrs.indent) shifts.push({ pos, attrs: { ...node.attrs, indent } });
    return false;
  });
  return shifts;
};

/** The paragraphs of the selection one step further in or out; those in a list stay as they are. */
const shift =
  (by: number) =>
  ({ state, tr, dispatch }: CommandProps) => {
    const shifts = shiftsIn(state, by);
    // setNodeMarkup ändert nur Attribute, keine Größen: die Positionen bleiben gültig.
    if (dispatch) for (const { pos, attrs } of shifts) tr.setNodeMarkup(pos, undefined, attrs);
    return shifts.length > 0;
  };

export const Indent = Extension.create({
  name: "indent",
  addGlobalAttributes() {
    return [
      {
        types: TYPES,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element: HTMLElement) => indentOf(element.style.marginLeft),
            renderHTML: ({ indent }: { indent?: number }) =>
              indent ? { style: `margin-left: ${indent * STEP}px` } : {},
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      indent: () => (props) => props.commands.sinkListItem("listItem") || shift(1)(props),
      outdent: () => (props) => props.commands.liftListItem("listItem") || shift(-1)(props),
    };
  },
});
