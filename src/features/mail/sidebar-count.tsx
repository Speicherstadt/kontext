/** Die Zahl am Ende einer Zeile oder Kopfzeile der linken Spalte (DESIGN.md, „Zahlen in der Seitenleiste“). */
import { cn } from "@/lib/cn";

/**
 * `noMenu`: Die Zeile hat kein „…“ (size-7). Wo es an den anderen immer steht, rückt die Zahl um
 * seine Breite ein (folder-menu.tsx); nicht die Zeile, sonst fehlte dem Namen der Platz.
 */
export const Count = ({ value, noMenu }: { value: number; noMenu?: boolean }) =>
  value > 0 ? (
    <span
      className={cn(
        "ml-auto font-mono text-[12px] text-muted",
        noMenu && "mr-7 md:pointer-fine:mr-0",
      )}
    >
      {value}
    </span>
  ) : null;
