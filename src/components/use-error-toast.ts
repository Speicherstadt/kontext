import { useToast } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";

/** Meldet einen Fehler unten am Rand, etwa als `onError` einer Mutation. */
export const useErrorToast = () => {
  const toast = useToast();
  return (error: unknown) =>
    toast.show(m.common_error({ message: (error as Error).message }), "error");
};
