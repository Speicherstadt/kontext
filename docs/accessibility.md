---
title: "Accessibility: WCAG 2.2 AA in mail and calendar"
description: >-
  What Kontext does for screen readers, keyboard, contrast and motion, how it is tested, what is
  still open and what to put in your statement.
---

# Accessibility

Kontext should be usable by everyone, also with a screen reader, with the keyboard only or with enlarged text.

The target is **WCAG 2.2 level AA**, the core of the European standard EN 301 549 and thus of the BITV 2.0, which applies to public bodies. In public tenders and for workplaces of employees with disabilities (SGB IX § 164), that is the benchmark.

Jump to: [Keyboard](accessibility-keyboard.md) · [Screen readers](#screen-readers) · [What is still open](#was-noch-offen-ist) · [Statement](#barrierefreiheitserklarung)

## What Kontext does for it { #was-kontext-dafur-tut }

### Screen readers { #screen-readers }

- **Names:** every button without text has one (“Reply”, “Mark as read”); icons next to it are hidden.
- **Messages** like “Sent” or errors are read aloud. A message with “Undo” also names the key, Ctrl+Z or Cmd+Z.
- **On the phone** and for other buttons the message says that the button is at the end of the page.
- **Roles:** lists, select fields and the recipient field carry them; the open mail, selected day and selected view are marked as current.
- **Mail list:** an unread mail starts with “Unread”, before the sender.
- **Hints:** the hint below a field is read with it; a wrong entry marks the field as invalid, and its message is read aloud.
- **Language:** the page is marked up in the selected language (`lang`).

### On the phone { #on-the-phone }

- **Long press:** what it opens, such as actions for a chat message, a screen reader or keyboard reaches through its own button, shown on keyboard focus.
- **Closing the sheet** returns the focus there, unless the choice opened something, such as the field for editing. After editing or “Turn into task”, the focus returns there too.
- **A thread** opens with the focus on “Back to conversation”, so the keyboard stays closed.

!!! warning "Pinch-to-zoom is turned off"

    It is off everywhere, also in a mail. Larger text comes from the font size of the browser or system, on the desktop from Ctrl and Plus.

### Contrast, motion, colors { #contrast }

- **Contrast:** text has at least 4.5 : 1 against its background, the border of a checkbox and the ring around the chosen color 3 : 1, in light and dark.
- **Motion:** what opens slides or fades in once, in at most a third of a second, and never holds up a key or the focus. On the phone a view also slides out when you go back; touching the screen ends the movement at once. Dialogs and menus close instantly.
- **Reduced motion:** with “Reduce motion” on in the system, views, mails, sheets, menus, hints and dialogs appear without animation.
- **Light and dark** follow the device or your choice under *Settings → Appearance*.

**Forced colors** (contrast themes on Windows):

- **Controls:** the system draws the checkboxes; switches and the dots for something new show in system colors.
- **Keep their colors:** the dots of categories and events and the color pickers of categories and calendars.
- **Selected, open or highlighted** things (menus, lists, filters, navigation, chosen color) have a frame in the system's highlight color.
- **Not yet:** the size and color menus of the editor do not show the current choice. In the calendar, the line for the current time and the bars for busy times in *Availability* are missing.
- **Disabled controls** take the system's color for disabled text.

Time limits and confirmation questions are described under [Enough time](accessibility-keyboard.md#time) and [Questions](accessibility-keyboard.md#questions).

## How it is tested { #wie-es-gepruft-wird }

For every pull request with code changes and on `main`, an automatic test checks the pages below with [axe-core](https://github.com/dequelabs/axe-core) against the rules of WCAG 2.2 AA, except the rule against blocked pinch-zoom (see above). A single violation turns it red.

- **Pages:** sign-in, start page, second step setup, Mail, New mail, Calendar, Contacts, Chat, Tasks, Settings, Documents, in light and dark, on desktop and phone.
- **Keyboard:** a second test goes through the paths with the keyboard only: skip to content, dialogs open and closed, the small month, sending with Ctrl+Enter.
- **Labels:** the other end-to-end tests find elements the way a screen reader does (by role and name).

A machine only finds part of the problems, though. Whether a label is understandable, the reading order is right and a flow can be done with a screen reader has to be checked by a human.

## What is still open { #was-noch-offen-ist }

- **Manual testing:** a complete pass with NVDA, VoiceOver and TalkBack is still pending, as is a test following the BITV test procedure by an independent body.
- **Mails from outside:** how accessible a received HTML mail is depends on its sender.
- **A link's target:** the mouse cannot be moved onto the line that shows it, which WCAG 1.4.13 requires.
- **Zooming on the phone:** pinch-to-zoom is not possible (see [On the phone](#on-the-phone)); a strict reading of WCAG 1.4.4 requires it.
- **Forced colors:** the size and color menus of the editor do not show the current choice.
- **Video calls:** there are no live captions yet.
- **Documents:** Word, Excel and PowerPoint are opened by [Schreibzeug](documents.md); how far its editor works with a screen reader is described in its own documentation.

## Accessibility statement { #barrierefreiheitserklarung }

Public bodies have to publish an accessibility statement for their applications. If you run Kontext, you can take this page as a basis.

Compliance status: “partially compliant” as long as the manual testing is pending, with the open points above as non-accessible content.
