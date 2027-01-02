---
title: "Email signatures and text snippets"
description: >-
  Set a signature per address, keep several, add logos or your finished HTML, use the company
  signature and insert standard replies.
---

# Signatures and snippets

Set up your signature once per sender address. Snippets save you typing the same reply again.

Jump to: [Set a signature](#set) · [Several signatures](#several) · [Logo and pictures](#logo) · [Snippets](#snippets)

## Set your signature { #set }

1. Open *Settings → Signature*.
2. For every address you send from (your own, info@ …), enter the sender name.
3. Write a signature with formatting and, if you like, a default for [“Reply to”](mail-writing.md#reply-to).
4. Choose “Save”.

A new mail gets the signature of the sender address, a reply gets it above the quote. In a shared mailbox,
your signature for its address applies too, unless the mailbox has its own.

## Changing the sender { #change }

If you choose another address under “From”, its signature replaces the previous one, also in a reopened draft.

- **Your text** stays.
- **Changed by hand?** Kontext asks before it replaces a signature you edited in this mail.
- **Deleted** signatures do not come back.

## Several signatures { #several }

Under “More signatures” you create, edit, duplicate and delete further ones, each with a name, for example a short one or one in English.

- **Defaults:** per address, choose one for new mails and one for replies and forwards, “None” included.
- **Only one signature?** It applies to both.
- **While writing,** “Choose signature” in the bar swaps only the signature; text and quote stay.
- **Kept:** a draft keeps your choice, also when you change the sender. Kontext asks before replacing a hand-edited one.
- **Deleting a default** leaves that address without one.

!!! warning "Do not delete the file kontext-signatures.json"

    Your signatures are kept in your mailbox in this file, at most 5 MB in all.

Other mail programs see only the default for new mails.

## Logo and pictures { #logo }

Use “Insert picture” in the bar, or paste or drop one. It appears at most 240 pixels wide at first, and
Kontext shrinks a large photo to match.

- **Edit:** click a picture and choose “Edit picture” for alternative text, width and link.
- **Inside the mail:** recipients see pictures without loading anything from the internet.
- **Exception:** a picture that came with a web address in pasted HTML stays on the internet.
- **Size:** about 98 KB per signature including pictures; Kontext tells you when it is too large.

## Use a finished HTML signature { #html }

“Editor / HTML” above the field switches to the source.

1. Paste its HTML, or copy the signature itself (from Word, from a mail) and paste that.
2. Or use “Load HTML file”; classic Outlook for Windows keeps its own as `.htm`.
3. Check the preview, which shows the result.
4. Choose “Save”.

- **From a mail in Kontext,** embedded pictures come along. An internet picture stays a link if the mail showed it, else a placeholder.
- **Kept:** layout tables, fonts and spacing. **Removed:** scripts and forms.
- **“Light / Dark”** above the preview shows the signature as it looks in a mail you read in Kontext in the dark theme,
  where a dark logo on a transparent background disappears. It only changes the preview. Other mail programs may show it differently.
- **Back to the editor** asks first if something would be lost.
- **While writing,** an HTML signature is one closed block that “Remove signature” takes out as a whole.
- **Editor signatures** can still be changed in the mail. Text copied from another mail never counts as your signature.

??? note "A picture is missing"

    A picture that did not come along with the HTML leaves a placeholder, in the preview and the editor.

    - Click it for “Paste from clipboard” or “Choose file …”, or drop a file there.
    - The picture takes the width the signature gives it.
    - Ctrl+V works too once the menu is closed again (Esc).
    - In the preview, a click replaces any other picture the same way.
    - In the HTML source, Ctrl+V or “Insert picture” puts a new one at the cursor.

## Company signature { #company }

If the company administration creates one and applies it for everyone, it replaces all employees' signatures.

- **Yours is not lost:** it is kept under “More signatures”.
- **Several templates** are also in the “Choose signature” menu.

## Snippets { #snippets }

Snippets are standard replies, your own and shared ones for info@. When you insert one, these fields fill in:

| Field | Becomes |
| --- | --- |
| `{Name}` | the recipient's name |
| `{Vorname}` | their first name |
| `{Datum}` | today's date |
| `{Absender}` | your own name |

Any other word in curly braces is its own field, for example `{Auftragsnummer}`. Kontext asks for all fields
of the snippet in a small window and fills in your answers.

A field left empty stays as `{Feld}` in the text, so you do not forget it.

![“Fill in the snippet” window with the fields Auftragsnummer (order number) and Termin (appointment) over a new mail](screenshots/snippet-fields.png)
