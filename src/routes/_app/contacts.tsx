import { createFileRoute } from "@tanstack/react-router";
import { ContactsPage } from "@/features/contacts/contacts-page";
import { z } from "@/lib/zod";

export const Route = createFileRoute("/_app/contacts")({
  validateSearch: z.object({
    /** The open contact, or "new". */
    id: z.string().optional().catch(undefined),
    /** The account of the open contact when it is not the user's own (a shared address book). */
    account: z.string().optional().catch(undefined),
    /** Only this address book (`accountId:bookId`). */
    book: z.string().optional().catch(undefined),
    edit: z.boolean().optional().catch(undefined),
    /** Wonach gesucht werden soll (components/use-search-words.ts). */
    q: z.string().optional().catch(undefined),
    /** "Weitere Kontakte" or "Zusammenführen und korrigieren" instead of a contact. */
    manage: z.enum(["other", "cleanup"]).optional().catch(undefined),
  }),
  component: ContactsRoute,
});

function ContactsRoute() {
  return <ContactsPage search={Route.useSearch()} />;
}
