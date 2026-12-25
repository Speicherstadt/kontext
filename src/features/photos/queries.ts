/**
 * Photos of people: the colleagues' profile photos (Kontext's server, /api/photos) and the photos
 * in one's contacts. `usePictureOf` finds the one for a mail's sender, or else the logo of their
 * company (logos.ts); `useOwnPhoto` changes one's own.
 */
import {
  type UseQueryResult,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { useClient } from "@/auth/auth";
import { type BookRef, contactsQuery, useBooks } from "@/contacts-core/queries";
import { useMe, usePrincipals } from "@/directory/queries";
import { domainOf } from "@/lib/external-hint";
import { type ContactCard, contactPhoto } from "@/lib/jscontact";
import {
  addressKey,
  colleaguePhotoUrl,
  type PhotoKey,
  type Picture,
  type PictureKey,
  photoFinder,
} from "@/lib/photo";
import { sharedWith } from "@/lib/sharing";
import { useLogoOf } from "./logos";
import { squarePhoto } from "./make-photo";

const KEY = ["photos"];

type Versions = Record<string, number>;

const request = async (method: string, body?: Blob): Promise<Versions> => {
  const response = await fetch("/api/photos", {
    method,
    credentials: "same-origin",
    headers: body ? { "content-type": "image/jpeg" } : undefined,
    body,
  });
  const result = (await response.json().catch(() => ({}))) as {
    photos?: Versions;
    error?: string;
  };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result.photos ?? {};
};

const useVersions = (): Versions =>
  useQuery({ queryKey: KEY, queryFn: () => request("GET"), staleTime: 5 * 60_000 }).data ?? {};

/** Address → photo of every contact that carries one. Outside the component, so it stays memoized. */
const contactPhotos = (results: UseQueryResult<ContactCard[]>[]): Map<string, string> => {
  const photos = new Map<string, string>();
  for (const card of results.flatMap((result) => result.data ?? [])) {
    const photo = contactPhoto(card);
    if (!photo) continue;
    for (const { address } of Object.values(card.emails ?? {})) {
      if (!photos.has(addressKey(address))) photos.set(addressKey(address), photo);
    }
  }
  return photos;
};

/** Die Domains der Kontakte, erst wenn alle geladen sind. */
const contactDomains = (results: UseQueryResult<ContactCard[]>[]): string[] | undefined =>
  results.some((result) => result.isPending)
    ? undefined
    : results
        .flatMap((result) => result.data ?? [])
        .flatMap((card) => Object.values(card.emails ?? {}))
        .map(({ address }) => domainOf(address));

/**
 * Ob außer einem selbst noch jemand das Adressbuch sieht. Nur aus diesen fragt die App nach Logos:
 * Welche Domains ein Logo haben, kann jeder Angemeldete erfragen, und wer in einem privaten
 * Adressbuch steht, geht niemanden etwas an, auch nicht die Website selbst.
 */
const isShared = ({ isPersonal, book }: BookRef): boolean =>
  !isPersonal || sharedWith(book.shareWith).length > 0;

const NO_CONTACTS: ReadonlyMap<string, string> = new Map();

const useFinder = (contacts: ReadonlyMap<string, string>) => {
  const versions = useVersions();
  const { data: principals } = usePrincipals();
  return useMemo(
    () => photoFinder({ versions, colleagues: principals ?? [], contacts }),
    [versions, principals, contacts],
  );
};

/**
 * `photoOf({ id, email })` for colleagues only (chat, calls, tasks): their profile photos,
 * without loading the address books.
 */
export const useColleaguePhotoOf = (): ((person: PhotoKey) => string | undefined) =>
  useFinder(NO_CONTACTS);

/** The picture beside a mail: a colleague's photo, a contact's, else the logo of the company. */
export const usePictureOf = (): ((person: PictureKey) => Picture) => {
  const client = useClient();
  const { books, isPending } = useBooks();
  const photos = useQueries({
    queries: books.map((book) => contactsQuery(client, book)),
    combine: contactPhotos,
  });
  const domains = useQueries({
    queries: books.filter(isShared).map((book) => contactsQuery(client, book)),
    combine: contactDomains,
  });
  const photoOf = useFinder(photos);
  const logoOf = useLogoOf(isPending ? undefined : domains);
  return (person) => {
    const photo = photoOf(person);
    return photo ? { photo } : { logo: person.sender && logoOf(person.sender) };
  };
};

/** One's own profile photo, to show and change in the settings. */
export const useOwnPhoto = () => {
  const queryClient = useQueryClient();
  const me = useMe();
  const versions = useVersions();
  const settle = (photos: Versions) => queryClient.setQueryData(KEY, photos);
  const set = useMutation({
    mutationFn: async (file: File) => request("PUT", await squarePhoto(file)),
    onSuccess: settle,
  });
  const remove = useMutation({ mutationFn: () => request("DELETE"), onSuccess: settle });
  const version = versions[me];
  return {
    url: me && version !== undefined ? colleaguePhotoUrl(me, version) : undefined,
    set: set.mutateAsync,
    remove: remove.mutateAsync,
    busy: set.isPending || remove.isPending,
  };
};
