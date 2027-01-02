/** Name and icon of this instance in the app: what the server says now, until then what the page came with. */
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import type { AppIdentity } from "@/lib/app-identity";
import { askAppIdentity } from "./ask";
import { showIdentity, shownIdentity } from "./shown";

export const APP_IDENTITY_KEY = ["app-identity"];

const useAnswer = (): AppIdentity | undefined =>
  useQuery({
    queryKey: APP_IDENTITY_KEY,
    queryFn: askAppIdentity,
    staleTime: 5 * 60_000,
    retry: false,
  }).data;

export const useAppIdentity = (): AppIdentity => useAnswer() ?? shownIdentity();

/** Once, at the root: title and icons of the page follow the server. */
export const useShowAppIdentity = (): void => {
  const answer = useAnswer();
  useEffect(() => {
    if (answer) showIdentity(answer);
  }, [answer]);
};
