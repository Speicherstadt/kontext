/**
 * Eine Ansicht, die ohne Netz nichts Richtiges zeigt (src/offline): Dann steht hier `fallback`. Einmal
 * offen bleibt sie offen, mit allem, was schon geladen oder geschrieben ist.
 */
import { type ReactNode, useState } from "react";
import { readingOffline } from "@/lib/reading-offline";
import { m } from "@/paraglide/messages";

export const NeedsNetwork = ({
  fallback,
  children,
}: {
  fallback: ReactNode;
  children: ReactNode;
}) => {
  const reading = readingOffline.use();
  const [open, setOpen] = useState(!reading);
  if (!open && !reading) setOpen(true);
  return open ? children : fallback;
};

/** Der Satz einer leeren Ansicht. Ohne Netz weiß niemand, ob es wirklich nichts gibt. */
export const EmptyText = ({ text }: { text: string }) =>
  readingOffline.use() ? m.offline_not_here() : text;
