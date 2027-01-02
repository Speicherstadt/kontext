/** Der Übergang von einer Mail zur nächsten im Lesebereich, ohne Flackern (message-view.tsx). */
import { useEffect, useRef, useState } from "react";
import type { View } from "./mail-parts";

/** So lange steht noch das Bisherige, statt für einen Augenblick einem Platzhalter zu weichen. */
const PATIENCE_MS = 150;
/** Folgen zwei Mails so dicht aufeinander (j, k gehalten), kommt die zweite ohne Bewegung. */
const QUICK_MS = 300;

/** Ob diese Mail (ihre Id) schon länger lädt. */
export const useLate = (loading: string | undefined): boolean => {
  const [late, setLate] = useState<string>();
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setLate(loading), PATIENCE_MS);
    return () => {
      clearTimeout(timer);
      setLate(undefined);
    };
  }, [loading]);
  return loading !== undefined && late === loading;
};

/** Ob die Mail dicht auf eine andere folgte; steht fest, solange sie offen ist. */
const useQuick = (emailId: string | undefined): boolean => {
  const [turn, setTurn] = useState({ emailId, at: Number.NEGATIVE_INFINITY, quick: false });
  if (turn.emailId !== emailId) {
    const at = performance.now();
    setTurn({ emailId, at, quick: Boolean(turn.emailId) && at - turn.at < QUICK_MS });
  }
  return turn.quick;
};

/**
 * Was zu sehen ist: die Mail oder, solange sie nur kurz lädt, die vorige (`held`, nicht
 * bedienbar). `late`: Sie lädt länger, der Platzhalter darf erscheinen.
 */
export const useNextMail = (
  emailId: string | undefined,
  view: View | null | undefined,
  isPending: boolean,
) => {
  const last = useRef<View>(undefined);
  const late = useLate(emailId && isPending ? emailId : undefined);
  const quick = useQuick(emailId);
  useEffect(() => {
    if (!emailId || view || !isPending || late) last.current = view ?? undefined;
  });
  const held = emailId && isPending && !late ? last.current : undefined;
  return { view: view ?? held, held: !view && Boolean(held), late, quick };
};
