---
title: "Confidential end-to-end encrypted chats"
description: >-
  Mark chats and channels as confidential: messages, files and calls are end-to-end encrypted, with
  what you give up and what the server still sees.
---

# Confidential conversations in chat { #baustein-5-vertrauliche-unterhaltungen-im-chat }

Direct messages and channels can be end-to-end encrypted. Day to day, the chat is protected by [baseline protection](encryption.md#baustein-1-grundschutz-unsichtbar-fur-alles), with search, notifications and cards.

## Start one { #start }

!!! warning "What you give up"

    No search, only “Confidential message” in notifications and the channel list, no cards (they would be readable), tasks from a message only with a reference. Whoever joins later reads from then on.

1. Each member needs their own [key](encryption-keys.md).
2. Choose “New message” and tick “Confidential – end-to-end encrypted”.
3. Pick the members and start the conversation; for a channel choose “Create channel”.

The server refuses to create it, or to add someone, if a key is missing. A confidential direct message is a different one from the usual one with the same people.

## Continue an existing chat confidentially { #continue }

In the menu of a direct message or channel choose “Continue confidentially”. Kontext creates a new confidential conversation with the same members and posts a link to it in the old one.

!!! warning "The old history stays unencrypted"

    It stays where it is; the server already knew it.

## What is encrypted { #what }

- **Messages:** text, also thread replies and edits, and photos and files, signed with your own key.
- **Text only encrypted:** the server only accepts and stores encrypted text in such channels.
- **Files** are only “encrypted” to the server; names and types are inside the message. Photos have no small thumbnails and are downsized before upload.
- **Calls** are end-to-end encrypted too; the call says “End-to-end encrypted” once it is. Calling and answering there need an unlocked key; meetings via a link stay as before.

## Keys and signatures { #keys }

- **New key of a member:** Kontext remembers each member's key the first time in “Other people’s keys”. If it differs later, a notice above the conversation says whose key is new, with the fingerprint to compare.
- **Reading** needs your own key unlocked. If a signature doesn't match the sender, this is shown below the message.

!!! warning "The notice does not stop sending"

    New messages, files and calls already use the new key. Compare the fingerprint with the person before you write anything confidential, then choose “Confirm new key”.

## What the server still sees { #server-sees }

Channel names, who is a member, who writes when, who is mentioned, who reacts and how large files are – just not what they say ([all limits](encryption.md#grenzen-und-offene-punkte)).
