import { Bar, Loading } from "@/components/ui/placeholder";

const LINES = ["w-1/4", "w-11/12", "w-full", "w-4/5", "w-2/3"];

/**
 * Eine Mail, die noch lädt, in ihrer Form: Leiste, Betreff, Absender, Text. `shown` erst, wenn es
 * dauert (use-next-mail.ts); bis dahin steht nur die Linie der Leiste, damit nichts aufblitzt.
 */
export const MailPlaceholder = ({ shown }: { shown: boolean }) =>
  shown ? (
    <Loading className="enter-fade flex h-full min-h-0 flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="flex h-12 shrink-0 items-center gap-5 border-b border-border px-4 md:px-5"
      >
        {[1, 2, 3, 4].map((button) => (
          <Bar key={button} className="size-4 rounded" />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="mx-auto flex w-full max-w-[780px] flex-col gap-6 px-5 pt-6 md:px-6 xl:px-8"
      >
        <Bar className="h-5 w-3/5 rounded-md" />
        <div className="flex items-center gap-3">
          <Bar className="size-10 shrink-0" />
          <div className="flex flex-1 flex-col gap-2.5">
            <Bar className="w-1/3" />
            <Bar className="w-1/2" />
          </div>
        </div>
        <div className="flex flex-col gap-4">
          {LINES.map((width) => (
            <Bar key={width} className={width} />
          ))}
        </div>
      </div>
    </Loading>
  ) : (
    <div className="h-12 border-b border-border" />
  );
