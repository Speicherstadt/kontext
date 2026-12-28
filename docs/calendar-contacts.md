---
description: >-
  Calendar and contacts for the team on your own server: shared calendars, invitations,
  availability like in Outlook, a video meeting on the event, contacts with recent mails and
  events, groups, vCard, CalDAV and CardDAV for phones and Thunderbird.
---

# Calendar and contacts

Calendars and address books live in Stalwart and speak JMAP, CalDAV and CardDAV: what is in
Kontext is also on the iPhone, on Android (DAVx⁵) and in Thunderbird.

![Calendar in week view with a site meeting, a maintenance appointment and the month overview](screenshots/calendar.png)

## Calendar { #kalender }

### Views and editing { #ansichten }

- **Day, week, work week, month and list.** The work week shows Monday to Friday; the chosen view is in the
  address and stays when you page through or reload. On the phone there is no work week; it shows one day
  with the week bar above it, besides month and list.
- **Drag with the mouse** in the day, week or work week view: across free time to create an event for that
  span (in quarter hours, within one day), the event to move it, its lower edge to change the length.
  Escape cancels while you drag; touch and pen scroll instead.
- **Recurring events:** change or delete “This event only”, **“This and all following”** or “All events in
  the series”. With “This and all following”, the existing series ends before that event, and a new one with
  the changes starts there – like in Google and Outlook. [More](architecture-calendar.md#wiederkehrende-termine)

    ![Editing an event of a series with “This and all following”](screenshots/series-following.png)

- **Working hours:** Under *Settings → Appearance → Working hours* each person maintains their weekdays
  (also several time blocks per day) and time zone, stored in their account on the server.
    - Colleagues see the times outside them as “Unavailable”, and likewise an invitation you have declined
      or not answered yet. “Who's free?” suggests no events there.
    - Day and week in the calendar set their visible range to the saved working hours (7 am to 6 pm if none
      are set).
- **Search events:** The “Search events” field at the top (on the phone behind the magnifying glass) finds events
  by title, location, description and attendees (“Hoffmann”), past and upcoming, in the
  calendars shown; the upcoming ones are at the top. A series appears once. A hit
  opens the event on its day. [More](architecture-mailboxes.md#termine-und-aufgaben-suchen)
- **Move the start:** If you change the date or time of the start, the end moves with it; the
  duration stays, as in Google and Apple.
- **Duplicate an event:** On the event, “Duplicate” opens the editor with a copy: same title, location, video
  meeting, attendees, notes, reminder, “Show as”, calendar, documents and duration – for example for the
  second appointment at the site.
    - The date is at first that of the original; if you change the start, the end moves with it. A new event
      is saved, so the attendees get an invitation as with any new one.
    - From a series Kontext copies only the one event, without recurrence (you can choose it again in the
      editor); the copy has nothing to do with the series anymore.
    - Duplicate also works for events you may only read (for example an invitation); the copy then lands in
      your own calendar.

    ![Event “Baubesprechung Hoffmann” as a copy in the editor](screenshots/event-duplicate.png)

- **Right-click on an appointment** in the day, week, month or list opens its menu, also with the context-menu
  key or Shift+F10: what the event itself offers, under the same conditions – open, edit, duplicate, answer an
  invitation (the answer given has a checkmark), task for the appointment and delete.
    - Deleting asks no question, as on the event (see **Undo** below); for an event of a series “Delete” leads
      to “Delete this event only”, “Delete this and all following” (not on the first date) and “Delete
      series”.
    - A colleague's private event only offers “Open”; birthdays have no menu.
    - Shift+right-click shows the browser's own menu; on the phone a long press opens no menu.
- **Undo:** after deleting an appointment (also one date, “this and all following” or a series) a
  notice offers **Undo**; `z` or Ctrl+Z do the same ([how it works everywhere](app.md#ruckgangig)). Until the notice is gone
  the appointment is only hidden: nothing is deleted and no cancellation goes to the attendees.
  Signing out in this tab deletes right away. If you close or reload the tab during that time, the browser asks
  first; if you leave anyway, the appointment stays.
- **Print the calendar:** the printer at the top of the calendar, Ctrl+P or `p` prints the open view on
  A4 landscape, for example for the pinboard in the workshop:
    - week and day: the week as seven columns with all events including time and location, all-day ones first
    - month: the month grid with time and title; what does not fit into a day appears as “+2 more”
    - list: the next seven days from its first

    It prints the calendars currently shown, with their colors at the top as a legend and the time of printing
    at the bottom. Tasks are not printed. Only this sheet goes to the printer, not the app, and it loads
    nothing from outside. [More](architecture-calendar.md#kalender-drucken)

    ![The printed week: seven columns with events, time and location](screenshots/calendar-print.png)

### In an event { #im-termin }

- **Notes with links:** Web addresses in an event's notes are links. Notes in HTML, as Outlook writes
  them for a Teams invitation, appear formatted, with “Join the meeting” as a link; scripts and
  pictures from the internet stay out, as in a mail. If you edit such an event and leave the notes
  as they are, they stay formatted; if you change them, they are saved as text, and the links stay
  as addresses. The answer page of an invitation shows the notes the same way.
  Long notes are folded after a few lines; “Show more” shows them whole, and so does moving to
  a link in them with Tab. [More](architecture-calendar.md#notizen-eines-termins)
- **Suggest locations:** In the “Location” field Kontext suggests addresses and businesses from three letters on
  (from OpenStreetMap), for example “Bäckerei Müller, Hauptstraße 5, 79098 Freiburg”; free text like
  “Besprechungsraum 2” (meeting room 2) still works. What you type there is sent by the Kontext server to the
  location service Photon (komoot), not by the browser; can be switched off with `PLACES_URL=`.
  [More](architecture-calendar.md#orte-im-termin)
- **Open in maps:** On the event, the link opens the location in Apple Maps (iPhone, iPad, Mac) or
  Google Maps (otherwise); on the phone the maps app opens, and navigation is one tap away.
  Kontext itself shows no map.
- **Video meeting on the event:** One click creates a link; customers join in the browser without an
  account as soon as someone from the company is there. “Join” shows where it leads and asks first if
  the link is suspicious, as in a mail ([Where a link leads](mail.md#sicherheit)). See [Team chat and video calls](chat.md#videocalls-und-besprechungen).
- **Documents on the event:** attach a file from [Documents](documents.md). Invited colleagues may open it
  if you may share the file (files in the folder of a shared mailbox Kontext shares as the mailbox);
  invitees from outside cannot.
- **Task for the appointment:** in the event, “Task for the appointment” creates a task that is linked
  to it – from the task you get back to the event with one click
  ([Tasks](tasks.md)).
- **Private events:** “Private” in the editor (in your own calendars and those of the shared
  mailboxes) keeps the details to yourself: whoever sees the calendar through a share –
  deputy, colleagues with read access – sees only “Private” with the time, without title, location, notes
  and attendees, and cannot change the event. Stalwart itself already leaves out the details.
  Private events carry a small lock. [More](architecture-calendar.md#private-termine)
- **Book rooms and equipment:** If the company admin has set up rooms or equipment, the
  event shows the field “Room or equipment”. The availability shows right away when the room is free;
  Stalwart accepts automatically or declines a double booking, and the reply shows on the event as it does
  for people. Managers see the calendars of their rooms directly in the calendar list.
- **Reminder per event:** from “At the start” to “1 week before”, all-day events in the morning on the
  day or on days before; as a **Notification** on the devices or as **Mail**. Both arrive even when
  Kontext is closed: Stalwart sends the mail, the Kontext server delivers the notification as a push
  (where notifications are on). [More](architecture-calendar.md#erinnerungen-an-termine)

    ![New event with a reminder one day before by mail](screenshots/event-reminder.png)

### Invitations { #einladen }

- **Invite colleagues:** In the “Attendees” field Kontext suggests the colleagues from the
  company as you type (then contacts and contact groups); you do not need to know the address.
- **Who's free?** When you invite colleagues, Kontext shows who is busy at that time and
  suggests the next times when everyone is free – like Outlook's
  Scheduling Assistant. In the company everyone sees when colleagues are busy (without titles);
  can be switched off per calendar. [More](architecture-calendar.md#verfugbarkeit)
- **Invitations** with accept and decline; the bell shows what is still waiting for a reply, and the
  events of the day.
- **Invitations in mail:** When an invitation arrives by mail – from Outlook, Google, Apple or from
  colleagues –, above the text you see what, when and where, whether the event is already in the calendar and
  what you replied, plus **Accept**, **Maybe**, **Decline** and **Add to calendar**.
  The reply goes to the organizer, the event lands in the calendar; if the organizer cancels,
  “Remove from calendar” takes it out. [More](architecture-calendar.md#einladungen-in-der-mail)

    ![Invitation from Petra Keller in the mail with Accept, Maybe, Decline and Add to calendar](screenshots/mail-invitation.png)

- **Invitations in the Kontext look:** Kontext sends them itself, on behalf of the organizer, with
  the time including time zone, location, video meeting, attendees and the buttons Yes / No / Maybe.
  One click is enough, also for customers without an account; Gmail, Outlook and Apple also show their
  own buttons. Changes and cancellations go out the same way. [More](architecture-calendar.md#einladungen)
- **Invite as info@:** An event in the calendar of a shared mailbox (info@, rechnung@)
  invites as the mailbox: info@ is the organizer, the invitation goes out from info@ and
  is in its “Sent”, and the replies come back to info@ – to everyone who looks after the mailbox,
  not to the colleague who entered the event. [More](architecture-calendar.md#einladungen)

### Managing calendars { #kalender-verwalten }

- **Show and hide calendars** with the checkmark in the sidebar: applies on all devices, also
  for colleagues' calendars; for the others the calendar stays as it is.
- **Right-click on a calendar** in the sidebar opens its menu, also with the context-menu key or
  Shift+F10 on its checkmark: *Show*, then what *Manage calendars* offers for it – *Name and
  color*, *Share* and *Delete calendar* for your own (not for the default calendar), *Reminder*
  where you may edit, *Export as .ics* for every calendar. On *Tasks due* and *Birthdays* the menu
  only has *Show*. Shift+right-click shows the browser's own menu. Narrow windows and the phone
  have no sidebar; there the calendars are in *Manage calendars*.
- **Name and color:** In *Manage calendars* the pencil next to one of your own calendars opens
  its name and its color (seven to choose from). [More](architecture-calendar.md#adressbucher-und-kalender-teilen)
- **Reminder per calendar:** In *Manage calendars* the bell next to a calendar sets the reminder that new
  events in it get, separately for events with a time and all-day ones – for example “Baustellen”
  (construction sites): one day before by mail.
    - The new event takes it into the form, where you can still change it.
    - Without a setting it is a notification 15 minutes before, and none for all-day events.
    - The setting applies to you and is stored in Stalwart on the calendar (`defaultAlertsWithTime`,
      `defaultAlertsWithoutTime`). In a shared calendar, as long as you set none of your own, the one of the
      person who owns it applies.

    ![Reminder for “Mein Kalender” (My calendar): 30 minutes before, all-day one day before by mail](screenshots/calendar-default-reminder.png)

- **Share calendars** with colleagues: availability only, read or edit. All calendars
  together with mailbox and contacts at once: [Deputy](mail.md#abwesenheit-und-signaturen).
- **Add public holidays:** Under *Manage calendars* choose the federal state; Kontext creates the
  calendar “Feiertage &lt;state>” and enters the statutory public holidays for this and
  next year, all-day and as “free” (they do not block anyone's availability). Through
  CalDAV they are on the phone too. Clicking again in the new year adds what is missing.
  [More](architecture-calendar.md#feiertage)
- **Subscribe to calendars:** Under *Manage calendars* add a calendar by its address
  (iCal, `webcal://`), for example school holidays, garbage collection or a supplier's events. It appears
  as a calendar of its own, also through CalDAV on the phone, updates every six hours (or
  at the push of a button) and does not count for availability. “End subscription” deletes it again.
  [More](architecture-calendar.md#kalender-abonnieren)

    ![Manage calendars with a subscribed calendar and the address of a second one](screenshots/calendar-subscriptions.png)

- **Import events from a file:** Under *Manage calendars → Import from a file* choose an iCalendar file
  (`.ics`) – for example an export from Google, Outlook or Apple or a supplier's events – and the calendar
  they should go into (your own, shared ones you may edit and those of info@ & Co.).
    - The preview shows each event with date and time, series as “Series”, and how many are new and how many
      already exist (same UID); “Import” enters only the new ones.
    - Series keep their changed events. Attendees get no message.
    - Unlike a subscription, nothing stays connected: importing a new version of the file again only adds what
      is new. [More](architecture-calendar.md#termine-aus-einer-datei)

    ![Manage calendars with the preview of an .ics file: four new events, one already there](screenshots/calendar-ics-import.png)

- **Export a calendar as .ics:** Under *Manage calendars* the down arrow
  next to a calendar (your own or shared) saves all its events as `<Kalender>.ics`, past
  and upcoming, series with their changed and skipped events, attendees with their
  replies; a cancelled or tentative event stays so (`STATUS`). The file can be imported again into Google, Outlook, Apple or another Kontext.
  Reminders are left out.

### Also in the calendar { #im-kalender }

- **Tasks in the calendar:** your own open tasks on the day they are due. In week and
  day, tasks with a time are at that time in the grid; tasks without a time and
  overdue ones (on today) are with the all-day events. A right-click on a task opens its
  menu, as in the tasks ([Right-click on a task](tasks.md#rechtsklick-auf-eine-aufgabe)).
- **Birthdays:** The birthdays from the contacts (from all address books you can see)
  appear as all-day events in the calendar, with the age if the year of birth is known
  (“Petra Keller (52)”), otherwise only with the name. A click opens the contact. Anyone born on 29 February
  appears on 28 February in other years. Under *My calendars* the checkmark
  at “Birthdays” hides them (per device). The calendar is computed in Kontext from the contacts:
  it is always up to date, but cannot be edited and is not on the phone through CalDAV.
  [More](architecture-calendar.md#geburtstage)

    ![The month with four birthdays from the contacts, “Geburtstage” (Birthdays) under My calendars](screenshots/birthdays.png)

- **On the phone:** day view with week bar, month and list.

## Contacts { #kontakte }

### Looking at contacts { #kontakt-ansehen }

- **The customer at a glance:** the latest mails with them (also from info@), the next
  events, open tasks (linked to them or to a mail with them, from any mailbox; a right-click
  opens the [task's menu](tasks.md#rechtsklick-auf-eine-aufgabe)),
  linked documents, recent calls and “Call” through [telephony](telephony.md#was-man-damit-tut).
- **Create and edit**, also “Save as contact” right next to a mail: several
  numbers with their type (Mobile, Work, Home, Fax) and several mail addresses (“+ Number”,
  “+ Email”), position and department, website (its link is checked
  [as in a mail](mail.md#sicherheit)), birthday (it appears in the calendar under
  “Birthdays”), postal code and country as separate fields. Whatever else a contact from the phone or from a vCard
  has is kept when editing. [More](architecture-calendar.md#kontaktformular)
- **Photos** on contacts: visible in the list, next to their mails and when they call; through
  CardDAV also on the phone. Everyone also sets up their own photo for
  chat, calls and tasks under *Settings → Profile*. [More](architecture-calendar.md#fotos)
- **Groups** like “Lieferanten” (suppliers) that a mail goes to.
- **Other contacts** like in Google: anyone who wrote to you or whom you wrote to,
  but who is in no address book, appears here – with “Add to contacts” and “Write
  mail”. For this Kontext reads the last 500 mails of each mailbox (without spam and
  trash); newsletters (`List-Id`, `List-Unsubscribe`), senders like `noreply@`, colleagues and
  your own addresses are left out. Nothing is stored: whoever becomes a contact disappears from the
  list.

### Organizing contacts { #kontakte-ordnen }

- **vCard import and export**, **CSV import** (a customer list from Excel or an export from
  Outlook or Google; UTF-8, UTF-16 or Windows-1252, “;” or “,”) under *Address books*: Kontext
  maps the columns by their heading to the fields of the contact (first name, company, email,
  mobile, postal code …) and shows the first rows; each mapping can be changed or set to “don't
  import”. With Google's export the type of a number (Mobile, Fax …) comes from its
  label. Duplicates are detected during import.
- **Merge and correct:** Kontext suggests merging contacts with the same mail address, phone number
  (`07223 4711` and `+49 7223 4711` count as the same) or the same name;
  the count is next to the entry. The most complete contact remains; it
  gets all addresses, numbers, notes, links and address books of the others, and groups
  point to it. Merging only happens within one account and only where you may
  write. Names in all caps or all lowercase (“MAX MUSTERMANN”) Kontext offers in the usual
  spelling. The browser remembers “Ignore” until you sign out.
- **Share address books** with colleagues – read or edit, all at once with the
  [deputy](mail.md#abwesenheit-und-signaturen). Your own address books can be renamed under
  *Address books* with the pencil.
- **Move to …** on the contact (and for several selected ones) puts it into another
  address book of the same account, for example from “My contacts” to “Lieferanten”. Only
  address books you may write to are offered, and only if you may take it out of its current
  one. [More](architecture-calendar.md#adressbucher-und-kalender-teilen)
- **Several contacts at once:**
    - The checkbox in front of a contact selects it; with Shift all from the contact you last opened or
      selected, with Ctrl/⌘ individual ones in addition.
    - On phone and tablet “Select” or a long press starts the selection, then a tap selects (not while a
      contact or a group is being edited). `Esc` clears it.
    - Above the list you then see “Add to group”, “Move to …”, “Export as vCard” (one file `Kontakte.vcf`; a
      single contact under its name) and “Delete” (asks, with the count; not if a contact from an address book
      shared read-only is among them).
    - Kontext offers groups only if all selected contacts are in the same account as the group and you may
      change it: a group names its members by the `uid` of the card, which only applies within one account
      (RFC 9553).
- **Right-click on a contact** in the list opens its menu, also with the context-menu key or Shift+F10:
    - write a mail, call and edit (as in the contact's pane)
    - add to group, move, export as vCard and delete (as in the bar above)

    On a selected contact it acts on the whole selection (with several, only the actions of the bar). Groups
    have no menu, nor do the lines while a contact or group is being edited. Shift+right-click shows the
    browser's own menu; on the phone a long press selects instead.

![Contact Markus Hoffmann with upcoming events and recent mails](screenshots/contacts.png)

![Three contacts selected, above them group, vCard and delete](screenshots/contacts-bulk.png)

## With other programs { #mit-anderen-programmen }

Stalwart is also a CalDAV and CardDAV server: phones and Thunderbird find calendars and
address books through `https://kontext.firma.de/.well-known/caldav` or `…/carddav` and your own
mail address. Kontext provides tasks as separate CalDAV task lists, see
[Tasks](tasks.md#in-thunderbird-und-am-handy).
