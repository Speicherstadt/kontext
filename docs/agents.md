---
description: >-
  Connecting AI agents like Claude to Kontext (MCP server): look up customers, mails, appointments and tasks,
  create drafts, appointments (with colleagues), contacts and tasks – never send outside
  or delete; sign-in via OAuth or access key, every change logged.
---

# AI agents (MCP)

Kontext is an **MCP server** ([Model Context Protocol](https://modelcontextprotocol.io)): an
AI agent like Claude works with the mails, appointments, contacts and tasks of the person who
connected it – with exactly their permissions, shared mailboxes and “read only” included.

## What an agent can do { #was-ein-agent-kann }

- **Look things up:** “What happened last with Hoffmann?” – contact, latest mails from all
  mailboxes, appointments before and after, open tasks; search mails with the language of the search field
  (`von:`, `in:info@`, `ist:ungelesen` …), read conversations and PDF or text attachments, list
  appointments and tasks.
- **Create and change**, if you allow it: drafts (also as a reply with a quote, and with
  attachments: new files or those of an existing mail, 6 MB together), appointments
  with an invitation to colleagues, contacts, tasks.
- **Never outside on its own:** There is no deleting and no mail to anyone outside the company. A reply waits
  in “Drafts” until someone sends it in Kontext.
- **Appointments:** the agent only invites colleagues; they get the invitation and the appointment in their
  calendar just as from Kontext. It declines an outside address – you invite that one yourself in Kontext.
- **When a draft fails:** if the mailbox is full, nothing is saved and the agent is told so. In a mailbox you
  only have as a deputy it cannot create a draft; it is told that, and that it works in your own mailbox.
- **Log:** Every change is listed with the connection under “Recent changes”; at most 100
  changes per hour.

## Connecting { #verbinden }

- **Claude (app, desktop, claude.ai):** add `https://kontext.firma.de/mcp` as a connector and
  sign in in the browser (OAuth 2.1); Kontext asks what the agent may do, and for the password.
- **Claude Code, scripts and other clients:** under *Settings → AI agents*, create an
  access key and pass it as `Authorization: Bearer kontext_…`.

Every connection has its own session and can be disconnected individually; if an employee is
locked, their agents are disconnected too. Nothing needs to be set up on the server
([Installation → AI agents](installation-modules.md#ki-agenten)). The tools in detail:
[Architecture → Agents](architecture-modules.md#agenten-mcp).

## Assistant in the chat { #assistent-im-chat }

It also works without an agent of your own: at the top of the chat is the **Assistant**. You ask it in words
(“Was gab es zuletzt mit Keller Elektro?” – what happened last with Keller Elektro?, “Schreib Frau Keller, dass wir Dienstag kommen” – write to Ms. Keller that we're coming on Tuesday), it
uses the same tools as a connected agent, with the permissions of the person asking, and
creates drafts, appointments, contacts and tasks on request; what it has created is listed below
its answer. Like an agent, it sends nothing outside and deletes nothing: you send drafts yourself, and to
appointments it only invites colleagues.

- **Setting up:** The company admin enters a key for the
  Claude API (console.anthropic.com) under *Settings → Chat* and chooses the model
  ([Installation → AI agents](installation-modules.md#ki-agenten)). Without a key there is no
  assistant.
- **Costs:** Anthropic bills by usage; a question with a few lookups usually costs a few cents with
  the default model (Claude Sonnet 5.5).
- **Data:** The question and what the assistant looks up for it (mail and attachment text, appointments,
  contacts) go to Anthropic; this is stated below the input field. Kontext does not store the conversation; it
  stays in the open tab until you reload it, sign out or choose “New conversation”.
