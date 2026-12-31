import { type ReactNode, useRef } from "react";
import { ListResizer, useListColumn } from "@/components/shell/list-column";
import { useWidth } from "@/components/use-width";
import { type MailSearch, mailScreen } from "@/features/mail/search-params";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { QuietReceipts } from "./quiet-receipts";

type Screen = ReturnType<typeof mailScreen>;

/** Die Liste mit dem Griff für ihre Breite; eigene Komponente, damit Ziehen nur sie neu zeichnet. */
const ListColumn = ({ screen, children }: { screen: Screen; children: ReactNode }) => {
  const ref = useRef<HTMLElement>(null);
  // Hier gemessen, nicht im Griff: Der Layout-Effekt eines Kindes läuft, bevor diese Ref steht.
  const width = useWidth(ref);
  const { className, style } = useListColumn();
  return (
    <section
      ref={ref}
      data-skip-target
      aria-label={m.mail_list_region()}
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
  const screen = mailScreen(search);
  return (
    <>
      <QuietReceipts />
      <div
        className={cn(
          "enter-screen h-full shrink-0 flex-col border-r border-border bg-side",
          screen === "folders" ? "flex w-full md:w-sidebar" : "hidden lg:flex lg:w-sidebar",
        )}
      >
        {sidebar}
      </div>
      <ListColumn screen={screen}>{list}</ListColumn>
      <main
        // Vom Leser zum Verfasser wechselt nur der Inhalt; neu gleitet auch er am Handy herein.
        key={screen === "compose" ? "compose" : "reader"}
        aria-label={m.nav_mail()}
        className={cn(
          "enter-screen h-full min-w-0 flex-1 flex-col",
          screen === "reader" || screen === "compose" ? "flex" : "hidden md:flex",
          screen === "compose" && "enter-content",
        )}
      >
        {main}
      </main>
    </>
  );
};
