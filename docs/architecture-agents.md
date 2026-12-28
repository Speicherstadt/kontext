---
title: "AI agents and the assistant"
description: >-
  How AI agents reach Kontext over MCP: tools for reading and writing, limits, OAuth sign-in, access
  keys and the chat assistant.
---

# Agents and assistant

AI agents over the Model Context Protocol and the assistant in the chat.

## Agents (MCP) { #agenten-mcp }

Via the [Model Context Protocol](https://modelcontextprotocol.io), an AI agent (Claude
Code, Claude Desktop and other MCP clients) works with Kontext: It looks up customers, emails, events and
tasks and, on request, creates drafts, events, contacts and tasks – with the permissions
of the person who connected it (`server/mcp/`).

- **Interface:** `/mcp` on the Kontext server, Streamable HTTP without an MCP session: Every request
  gets a fresh server through `@speicherstadt/mcp` (`@modelcontextprotocol/server`, protocol
  2026-07-28 and 2025-11-25 down to 2024-10-07, exact `Origin` check against DNS rebinding, JSON
  answers, internal tool errors hidden; `server/mcp/server.ts`).

  The tools use the app's building blocks (`src/jmap/`, `src/lib/`) with the connection's Stalwart token;
  which accounts an agent sees is determined, as in the app, by Stalwart's JMAP session,
  shared mailboxes and “Read only” included. Tasks go through the same routes as
  in the app (`server/tasks/routes.ts`, called in-process), with their permissions, pushes to
  assignees and live updates.

### Tools for reading { #lese-werkzeuge }

- **Tools for reading** (`server/mcp/read-tools.ts`, `readOnlyHint`):

  | Tool                | Returns                                                                           |
  | ------------------- | --------------------------------------------------------------------------------- |
  | `list_accounts`     | own mailbox and shared mailboxes, what is in them, whether read-only              |
  | `search_contacts`   | contacts by name, company, address or number                                      |
  | `customer_overview` | contact, recent emails (all mailboxes), events before and after, tasks            |
  | `search_mail`       | search with the search field's language (`von:`, `nach:`, `in:info@`, `ist:ungelesen` …) |
  | `get_mail`          | one email as text, with folders and attachments (`partId`, name, type, size)      |
  | `get_attachment`    | the text of one attachment: PDF and text files                                    |
  | `get_thread`        | the emails of a conversation                                                      |
  | `list_events`       | events between two days, series as individual events                              |
  | `list_colleagues`   | the people in the company you can assign tasks to                                 |
  | `list_tasks`        | open (on request, completed) tasks of your own boards and the assigned ones       |

  Responses are kept small: text instead of HTML (`server/mcp/format.ts`), times in
  Europe/Berlin, long texts shortened with a note, plus the ids for follow-up questions. The
  customer overview searches emails by the addresses of the matching contacts (or the entered
  address, also `@firma.de`), events and tasks by participants, names and company.

- **Reading attachments** (`server/mcp/attachment-text.ts`): PDFs (recognised by their first bytes) and
  text files, at most 10 MB; scans have no text, other formats are refused. A PDF is read by pdf.js in a
  process of its own (`pdf-text-process.mjs`), one PDF after another, limited to 200 pages and 20 seconds,
  and given up when that process takes more than 512 MB, since whoever sends a mail chooses the file.

### Tools for writing { #schreib-werkzeuge }

- **Tools for creating and changing** (`server/mcp/write-tools.ts`, `server/mcp/writer.ts`), only
  with the permission “Can create and change”:

  | Tool             | Does                                                                                |
  | ---------------- | ----------------------------------------------------------------------------------- |
  | `create_draft`   | email as a draft in “Drafts” (own or shared mailbox); as a reply with recipients, “Re:”, quote and thread headers as in the app (`startCompose`); with attachments (below) |
  | `create_event`   | event in a calendar; invites colleagues (address or id from `list_colleagues`), no one from outside |
  | `create_contact` | contact in an address book                                                          |
  | `update_contact` | change fields of a contact; whatever is not named stays ([contact form](architecture-contacts.md#kontaktformular)) |
  | `create_task`    | task on a board, with due date, assignee and link to email and contact              |
  | `update_task`    | change a task, including completing it                                              |

  **Nothing leaves the house on its own:** There is no deleting and no email to the outside; a
  draft waits until someone sends it in Kontext. An event only invites colleagues: Every
  address must belong to a person in the company (`Principal/get`, like `list_colleagues`), otherwise
  `create_event` rejects the whole event (`colleagueAddresses`).

  The event is saved as in the
  app with `saveEvent` ([Invitations](architecture-calendar-invitations.md#einladungen)): Kontext sends the invitation from the organizer,
  Stalwart enters it for the colleagues, and they accept in the calendar – reply links are
  not signed for this. Emails are outside text and can slip an agent
  instructions (prompt injection); the description of `get_mail` and the
  server's instructions tell it to take email text only as information.

- **Attachments of a draft** (`server/mcp/attachments.ts`): A new file comes as Base64
  (`contentBase64`, with `name` and `type`), an existing one from an email the agent may read
  (`fromEmailId` and `partId`, with `fromAccountId` from another mailbox). A draft takes
  at most 20 files, 6 MB together: Stalwart takes 10 MB per request and Base64 is a third larger.
  `/mcp` reads up to 12 MB per request, so that somewhat too large files still get the tool's
  message instead of a 413.

  New files count towards [Stalwart's upload quota](architecture-migration.md#umzug) of the
  draft's account; once it is used up, no draft is created and the message says so. Everything is checked and uploaded (`Blob/upload`) before the draft is
  written, so a refused file leaves no draft. Names lose paths, line breaks and control
  characters, and a file from an email keeps its own name: whoever sends the draft sees only name and
  size. The log names the files, never their content.

### Log and connections { #agenten-protokoll }

- **Log and limit:** Every change is recorded with its message in `mcp_log` and in the
  settings with the connection (“Recent changes”). The server rejects more than 100 changes per hour.
- **Connecting:** both ways give the agent **its own session with its own Stalwart token**
  (`server/mcp/connections.ts`, table `mcp_key`): you enter your password (and the code) once more, and the
  server uses it to sign in to Stalwart again. The connection therefore survives signing out in the browser and
  can be disconnected individually; disconnecting deletes the session, and with it the token and log. Blocking
  an employee ends all their sessions and thus also their agents. Stalwart extends the refresh token as long as
  the agent is working.

### Sign-in (OAuth 2.1) { #agenten-oauth }

For Claude (app, desktop, claude.ai) and other clients that only know an address. Kontext is the authorization
server: Better Auth's MCP plugin (`@better-auth/mcp` on `@better-auth/oauth-provider`, `jwt` for the keys;
`server/mcp/oauth.ts`). The flow follows the MCP specification:

1. `/mcp` without a token answers 401 with `WWW-Authenticate: Bearer resource_metadata=…` (RFC 9728).
2. The client reads `/.well-known/oauth-protected-resource/mcp` and
   `/.well-known/oauth-authorization-server/api/auth` (RFC 8414).
3. It registers, via Client ID Metadata Document (`@better-auth/cimd`, fetching only public addresses without
   redirects) or dynamically (RFC 7591).
4. It sends the person with PKCE to `/api/auth/oauth2/authorize`. Without a session this leads to sign-in
   (`/login` passes along the signed `oauth_query`, `src/auth/oauth-query.ts`).
5. Consent (`/agent-consent`): which agent, what it may do (“Can create and change” only if it requests
   `write`), and the password. `POST /api/mcp-oauth/consent` (`server/mcp/oauth-routes.ts`) checks the
   password, lets the provider complete the consent (it checks the signature) and only then creates the
   connection.

Tokens and access:

- Tokens are JWTs with `aud` = `<Adresse>/mcp` (RFC 8707), valid for one hour, with a refresh token.
- `/mcp` checks them against its own keys (JWKS, read internally via `127.0.0.1`) and looks up the connection
  by person (`sub`) and client (`azp`).
- If the connection is missing (disconnected, or ended with all of the person's sessions: new password,
  blocked, departure) or its Stalwart token has expired, the client gets the 401 with `resource_metadata`
  again; consent and refresh tokens are deleted in the process, so that the person is asked again.
- Only `authorization_code` and `refresh_token`: behind every token there is a person.
- A client with a redirect to `localhost` (Claude Code) counts as a native app (RFC 8252).
- **Discovery and Caddy:** The two `/.well-known/oauth-*` paths sit on the root and go
  to Better Auth (`server/wiring/agents.ts`); Caddy gives them to Kontext instead of Stalwart (`deploy/Caddyfile`).

### Access key and limits { #agenten-schluessel }

- **Access key:** for Claude Code, scripts and clients without sign-in in the browser. It is created under
  “AI agents”; SQLite only holds the SHA-256, the key itself is shown once. The agent sends it as
  `Authorization: Bearer kontext_…`.
- **Password attempts:** Creating a key and giving consent check the password at Stalwart; both
  count per person against the same limit as sign-in (`SIGN_IN_PER_MINUTE`,
  `server/mcp/attempts.ts`), so that a signed-in browser left open is no way
  to guess the password or code.

### Assistant in the chat { #assistent-im-chat }

The same toolbox without a separate agent: `/api/assistant` (`server/assistant/`) lets Claude
work with `TOOLS` via the Messages API, as the signed-in person – with the Stalwart token
of their browser session, that is, with their permissions (`createToolContext` in `server/mcp/routes.ts`, as for
`/mcp`).

The loop (`agent.ts`): Claude asks for tools, the server checks the input against the
schema, runs them (`runTool`) and sends the results back until an answer in text
comes; at most ten rounds, and tools from an aborted answer (`max_tokens`,
`refusal`) do not run. Instructions as for `/mcp` (email text is outside text), plus person and
date; system prompt and tools are cached (`cache_control`), `effort: medium` keeps the
costs low.

- **On and off:** The company admin sets the key and model (`/api/company/assistant`,
  `server/company/assistant.ts`); the key is stored sealed in `company_setting` and never goes
  back to the browser, only its last four characters. `GET /api/assistant` tells the app whether
  it exists, and then the assistant is at the top of the chat (`src/features/assistant/`). The demo has none.
- **Conversation:** stays in the app, in the query cache, which signing in and out clears; every question sends
  the previous questions and answers along as text (answers without text are left out), the server keeps
  nothing. What was created comes back as the writer's message and is shown
  under the answer.
- **Limits:** ten questions and twenty changes per person and minute (in memory, like
  `server/mcp/attempts.ts`); changes do not end up in `mcp_log`, since they can be seen in the app. As with `/mcp`, outside email text can try to trigger
  changes (prompt injection); nothing beyond what the tools allow is possible: drafts, events only with
  colleagues, contacts and tasks, no sending to the outside, no deleting.

**Later:** calls and chat as tools; the assistant also via Amazon Bedrock (EU).
