/**
 * Kleine Meldungen unten („Mail gesendet“), ohne Bibliothek. Eine kann etwas anbieten: `undo`
 * („Rückgängig“) auch mit `z` und Strg+Z, solange sie steht (use-undo-keys.ts), jede andere `action`
 * nur als Schaltfläche. Damit läuft sie nicht ab, solange Maus oder Fokus darauf sind (WCAG 2.2.1),
 * außer mit eigener Frist (`duration`).
 */
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { ctrlKeyName } from "@/components/ui/kbd";
import { useUndoKeys } from "@/components/use-undo-keys";
import { cn } from "@/lib/cn";
import { createStore } from "@/lib/store";
import { m } from "@/paraglide/messages";

type Tone = "info" | "error";
type Action = { label: string; run: () => void };
type Toast = {
  id: number;
  text: string;
  tone: Tone;
  duration: number;
  /** Läuft auch unter Maus oder Fokus ab. */
  fixed: boolean;
  action?: Action;
  undoable: boolean;
  onGone?: () => void;
  /** Hält eine Meldung mit Aktion auf. */
  pointer?: boolean;
  focus?: boolean;
};
type Options = {
  /** Bietet „Rückgängig“ an; ein Fehler dabei kommt als Meldung. */
  undo?: () => unknown;
  /** Etwas anderes als „Rückgängig“. */
  action?: Action;
  /** Die Frist der Aktion in ms, statt der üblichen; danach ginge sie nicht mehr. */
  duration?: number;
  /** Sie ist weg, ohne dass jemand ihre Aktion wollte: abgelaufen oder von neueren verdrängt. */
  onGone?: () => void;
};
/** Nimmt die Meldung weg, ohne `onGone`. */
type Close = () => void;
type ToastApi = { show: (text: string, tone?: Tone, options?: Options) => Close };

const PLAIN_MS = 4_000;
const ACTION_MS = 10_000;
const MOST = 3;

const ToastContext = createContext<ToastApi>({ show: () => () => {} });

export const useToast = (): ToastApi => useContext(ToastContext);

const isHeld = (toast: Toast) => Boolean(toast.action && (toast.pointer || toast.focus));

/** Welche einer neuen Platz macht: zuerst eine ohne Aktion, nie die unter Maus oder Fokus. */
const crowdedOut = (toasts: readonly Toast[]) =>
  toasts.length < MOST
    ? undefined
    : (toasts.find((toast) => !toast.action && toast.tone === "info") ??
      toasts.find((toast) => !isHeld(toast)));

/**
 * Die Meldungen und was mit ihnen geschieht. Außerhalb von React, damit eine zweite Taste oder ein
 * zweiter Klick noch vor dem Neuzeichnen sieht, dass die Meldung schon weg ist.
 */
const createToasts = () => {
  const store = createStore<readonly Toast[]>([]);
  const remove = (id: number) => {
    const toast = store.get().find((one) => one.id === id);
    if (toast) store.set(store.get().filter((one) => one !== toast));
    return toast;
  };
  const expire = (id: number) => remove(id)?.onGone?.();
  const run = (id: number) => remove(id)?.action?.run();
  const takeBack = async (undo: () => unknown) => {
    try {
      await undo();
    } catch (error) {
      show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
  const show: ToastApi["show"] = (text, tone = "info", options = {}) => {
    const { undo, onGone } = options;
    const action = undo ? { label: m.mail_undo(), run: () => void takeBack(undo) } : options.action;
    const duration = options.duration ?? (action ? ACTION_MS : PLAIN_MS);
    const id = Date.now() + Math.random();
    const crowded = crowdedOut(store.get());
    if (crowded) expire(crowded.id);
    const fixed = options.duration !== undefined;
    const toast = { id, text, tone, duration, fixed, action, undoable: Boolean(undo), onGone };
    store.set([...store.get(), toast]);
    return () => void remove(id);
  };
  return {
    api: { show },
    use: store.use,
    expire,
    run,
    hold: (id: number, by: Pick<Toast, "pointer" | "focus">) =>
      store.set(store.get().map((toast) => (toast.id === id ? { ...toast, ...by } : toast))),
    /** Nimmt zurück, was die neueste anbietet. */
    undoLast: () => {
      const last = store.get().findLast((toast) => toast.undoable);
      if (last) run(last.id);
      return Boolean(last);
    },
  };
};
type Toasts = ReturnType<typeof createToasts>;

/** Eine E-Mail-Adresse im Hinweis, auch mit Umlauten; `split` gibt sie als jeden zweiten Teil. */
const ADDRESS = /([\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+)/u;

/**
 * Adressen als Einheit: Am Handy brach „info@weber-haustechnik.test“ am Bindestrich um. Mit
 * inline-block rutscht die Adresse ganz in die nächste Zeile und bricht nur in sich um, wenn sie
 * breiter ist als der Hinweis (#554).
 */
const keepAddresses = (text: string): ReactNode[] =>
  text.split(ADDRESS).map((part, index) =>
    index % 2 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: Die Teile eines festen Textes verschieben sich nie.
      <span key={index} className="inline-block">
        {part}
      </span>
    ) : (
      part
    ),
  );

/** Läuft ab; angehalten bleibt der Rest der Zeit stehen. */
const useExpiry = ({ id, duration }: Toast, held: boolean, expire: (id: number) => void) => {
  const left = useRef(duration);
  useEffect(() => {
    if (held) return;
    const start = Date.now();
    const timer = setTimeout(() => expire(id), left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - start;
    };
  }, [id, held, expire]);
};

/**
 * Nur für Screenreader: wie man die Aktion erreicht. Bei Touch gibt es die Tasten nicht, dort wie
 * bei anderen Aktionen, wo die Schaltfläche steht.
 */
const ActionHint = ({ undoable }: { undoable: boolean }) => (
  <>
    {undoable ? (
      <span className="sr-only pointer-coarse:hidden">
        {m.toast_undo_hint({ keys: `${ctrlKeyName()}+Z` })}
      </span>
    ) : null}
    <span className={cn("sr-only", undoable && "pointer-fine:hidden")}>
      {m.toast_action_hint()}
    </span>
  </>
);

const Notice = ({ toast, toasts }: { toast: Toast; toasts: Toasts }) => {
  const { id, action } = toast;
  useExpiry(toast, isHeld(toast) && !toast.fixed, toasts.expire);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Maus und Fokus halten sie nur auf, zu bedienen ist die Schaltfläche.
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      onPointerEnter={() => toasts.hold(id, { pointer: true })}
      onPointerLeave={() => toasts.hold(id, { pointer: false })}
      onFocus={() => toasts.hold(id, { focus: true })}
      onBlur={() => toasts.hold(id, { focus: false })}
      className={
        toast.tone === "error"
          ? "enter-notice pointer-events-auto rounded-xl border border-danger bg-bg px-4 py-2.5 text-[14px] text-danger shadow-lg"
          : "enter-notice pointer-events-auto rounded-xl bg-primary px-4 py-2.5 text-[14px] text-onprimary shadow-lg"
      }
    >
      {keepAddresses(toast.text)}
      {action ? (
        <>
          <button
            type="button"
            onClick={() => toasts.run(id)}
            className="tap-area ml-3 font-medium underline-offset-2 hover:underline"
          >
            {action.label}
          </button>
          <ActionHint undoable={toast.undoable} />
        </>
      ) : null}
    </div>
  );
};

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts] = useState(createToasts);
  const shown = toasts.use();
  useUndoKeys(toasts.undoLast);
  return (
    <ToastContext.Provider value={toasts.api}>
      {children}
      <div
        aria-live="polite"
        className="over-screens-notices pointer-events-none fixed inset-x-0 bottom-[calc(6rem+var(--keyboard-height,0px))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-[calc(1.5rem+var(--keyboard-height,0px))]"
      >
        {shown.map((toast) => (
          <Notice key={toast.id} toast={toast} toasts={toasts} />
        ))}
      </div>
    </ToastContext.Provider>
  );
};
