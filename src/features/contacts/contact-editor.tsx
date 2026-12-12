/** Creating and editing a contact. */
import { useNavigate } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { DialogActions } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import {
  type BookRef,
  bookLabel,
  type Contact,
  startBook,
  useContactMutations,
} from "@/contacts-core/queries";
import { dataUri, squarePhoto } from "@/features/photos/make-photo";
import { PhotoPicker } from "@/features/photos/photo-picker";
import { type ContactForm, emptyContactForm, formToCard, toForm } from "@/lib/contact-form";
import { contactPhoto, fullName, mediaWithPhoto } from "@/lib/jscontact";
import { m } from "@/paraglide/messages";
import { useConfirmDelete } from "./contact-actions";
import { EmailRows, PhoneRows } from "./contact-rows";

type Props = {
  card?: Contact;
  books: BookRef[];
  /** The address book shown in the list; a new contact goes there when the user may write. */
  preferredBook?: string;
};

/** One empty row to type into where the card has no address or number yet. */
const withRows = (form: ContactForm): ContactForm => ({
  ...form,
  emails: form.emails.length ? form.emails : [{ address: "" }],
  phones: form.phones.length ? form.phones : [{ number: "", kind: "work" }],
});

/** The card to save; the photo only when it changed, so one in another format stays as it is. */
const cardOf = (form: ContactForm, card: Props["card"], photo: string | undefined) => ({
  ...formToCard(form, card),
  ...(photo === (card && contactPhoto(card)) ? {} : { media: mediaWithPhoto(photo ?? null, card) }),
});

export const ContactEditor = ({ card, books, preferredBook }: Props) => {
  const [form, setForm] = useState(() => withRows(card ? toForm(card) : emptyContactForm));
  const [photo, setPhoto] = useState<string | undefined>(card ? contactPhoto(card) : undefined);
  const writable = books.filter((book) => book.mayWrite);
  const [bookKey, setBookKey] = useState(() => startBook(writable, preferredBook));
  const { create, update, remove } = useContactMutations();
  const navigate = useNavigate();
  const toast = useToast();
  const confirmDelete = useConfirmDelete();
  type TextField = Exclude<keyof ContactForm, "emails" | "phones">;
  const set = (key: TextField) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));
  const text = (key: TextField, label: string, className?: string) => (
    <Label className={className}>
      {label}
      <Input value={form[key]} onChange={set(key)} autoComplete="off" />
    </Label>
  );

  const pickPhoto = async (file: File) => {
    try {
      setPhoto(await dataUri(await squarePhoto(file)));
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
  const toCard = () => cardOf(form, card, photo);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.given.trim() && !form.surname.trim() && !form.company.trim()) {
      toast.show(m.contacts_name_missing(), "error");
      return;
    }
    try {
      if (card) {
        await update.mutateAsync({ contact: card, card: toCard() });
        await navigate({ to: "/contacts", search: (prev) => ({ ...prev, edit: undefined }) });
      } else {
        const book = writable.find((b) => b.key === (bookKey || startBook(writable)));
        if (!book) throw new Error(m.contacts_book());
        const id = await create.mutateAsync({ card: toCard(), book });
        await navigate({
          to: "/contacts",
          search: (prev) => ({
            book: prev.book,
            id,
            account: book.isPersonal ? undefined : book.accountId,
          }),
        });
      }
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  const destroy = async () => {
    if (!card || !(await confirmDelete(fullName(card)))) return;
    try {
      await remove.mutateAsync(card);
      await navigate({ to: "/contacts", search: (prev) => ({ book: prev.book }) });
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  const cancel = () =>
    navigate({
      to: "/contacts",
      search: (prev) => (card ? { ...prev, edit: undefined } : { book: prev.book }),
    });

  return (
    <form
      onSubmit={submit}
      className="mx-auto flex max-w-[640px] flex-col gap-5 px-4 pt-3 pb-10 md:px-10 md:pt-9"
    >
      <button
        type="button"
        onClick={() => cancel()}
        className="flex items-center gap-1 self-start border-0 bg-transparent p-0 text-[14px] text-muted md:hidden"
      >
        <ChevronLeft size={20} /> {m.contacts_cancel()}
      </button>
      <h2 className="m-0 text-[22px] font-semibold">{card ? fullName(card) : m.contacts_new()}</h2>
      <PhotoPicker
        name={[form.given, form.surname].join(" ").trim() || form.company || "?"}
        photo={photo}
        onPick={(file) => void pickPhoto(file)}
        onRemove={() => setPhoto(undefined)}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!card && writable.length > 1 ? (
          <Label className="sm:col-span-2">
            {m.contacts_book()}
            <Select
              aria-label={m.contacts_book()}
              value={bookKey}
              onValueChange={setBookKey}
              options={writable.map((book) => ({ value: book.key, label: bookLabel(book) }))}
            />
          </Label>
        ) : null}
        <Label>
          {m.contacts_given()}
          <Input value={form.given} onChange={set("given")} autoFocus={!card} autoComplete="off" />
        </Label>
        <Label>
          {m.contacts_surname()}
          <Input value={form.surname} onChange={set("surname")} autoComplete="off" />
        </Label>
        {text("company", m.contacts_company())}
        {text("department", m.contacts_department())}
        {text("jobTitle", m.contacts_job_title())}
        <Label>
          {m.contacts_birthday()}
          <DateInput
            value={form.birthday}
            onChange={(birthday) => setForm((current) => ({ ...current, birthday }))}
          />
        </Label>
        <EmailRows rows={form.emails} onChange={(emails) => setForm({ ...form, emails })} />
        <PhoneRows rows={form.phones} onChange={(phones) => setForm({ ...form, phones })} />
        {text("street", m.contacts_street(), "sm:col-span-2")}
        <div className="grid grid-cols-[96px_1fr] gap-4">
          {text("postcode", m.contacts_postcode())}
          {text("city", m.contacts_city())}
        </div>
        {text("country", m.contacts_country())}
        <Label className="sm:col-span-2">
          {m.contacts_website()}
          <Input
            inputMode="url"
            value={form.website}
            onChange={set("website")}
            autoComplete="off"
          />
        </Label>
        <Label className="sm:col-span-2">
          {m.contacts_note()}
          <Textarea value={form.note} onChange={set("note")} />
        </Label>
      </div>
      <DialogActions
        leading={
          card ? (
            <Button variant="danger" onClick={() => void destroy()}>
              {m.contacts_delete()}
            </Button>
          ) : null
        }
      >
        <Button variant="ghost" onClick={() => cancel()}>
          {m.contacts_cancel()}
        </Button>
        <Button type="submit" variant="primary" disabled={create.isPending || update.isPending}>
          {m.contacts_save()}
        </Button>
      </DialogActions>
    </form>
  );
};
