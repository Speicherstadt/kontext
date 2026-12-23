import { type ReactNode, useRef } from "react";
import { ListResizer, useListColumn } from "@/components/shell/list-column";
import { useWidth } from "@/components/use-width";
import type { MailSearch } from "@/features/mail/search-params";
import { cn } from "@/lib/cn";
import { QuietReceipts } from "./quiet-receipts";

type Screen = "folders" | "compose" | "reader" | "list";

const screenOf = (search: MailSearch): Screen =>
  search.folders ? "folders" : search.compose ? "compose" : search.email ? "reader" : "list";

/** The list with the handle for its width; its own component, so dragging renders only this. */
const ListColumn = ({ screen, children }: { screen: Screen; children: ReactNode }) => {
  const ref = useRef<HTMLElement>(null);
  // Measured here, not in the handle: a child's layout effect runs before this ref is set.
  const width = useWidth(ref);
  const { className, style } = useListColumn();
  return (
    <section
      ref={ref}
      data-skip-target
      aria-label="Nachrichtenliste"
      style={style}
      className={cn(
        className,
        screen === "list" ? "flex" : "hidden md:flex",
        screen === "folders" && "md:hidden lg:flex",
      )}
    >
      {children}
      <ListResizer column={ref} width={width} />
    </section>
  );
};

/** The three columns, and on a phone the one screen the URL asks for. */
export const MailLayout = ({
  search,
  sidebar,
  list,
  main,
}: {
  search: MailSearch;
  sidebar: ReactNode;
  list: ReactNode;
  main: ReactNode;
}) => {
  const screen = screenOf(search);
  return (
    <>
      <QuietReceipts />
      <div
        className={cn(
          "h-full shrink-0 flex-col border-r border-border bg-side",
          screen === "folders" ? "flex w-full md:w-sidebar" : "hidden lg:flex lg:w-sidebar",
        )}
      >
        {sidebar}
      </div>
      <ListColumn screen={screen}>{list}</ListColumn>
      <main
        className={cn(
          "h-full min-w-0 flex-1 flex-col",
          screen === "reader" || screen === "compose" ? "flex" : "hidden md:flex",
        )}
      >
        {main}
      </main>
    </>
  );
};
