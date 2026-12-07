/** Hinweis „Extern“ as one question per address, for the marks in the list, when reading and writing. */
import { isExternal } from "@/lib/external-hint";
import { useInsideDomains } from "@/mail-core/external-hint";

/** Whether an address lies outside the company; never while the hint is off or not known yet. */
export const useIsExternal = (): ((address: string) => boolean) => {
  const inside = useInsideDomains();
  return (address) => inside !== null && isExternal(address, inside);
};
