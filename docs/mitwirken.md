---
title: "Contributing"
description: >-
  How to contribute to Kontext: taking on a task, branches and commits, working with AI agents,
  automatic checks, issues and review.
---

# Contributing

**You don't have to write code.** Reporting bugs, correcting the docs and testing new versions helps just as much. An [issue](#issues-schreiben) is enough.

Before every push, run the same checks as the CI; the commands are in the skill [`checks`](https://github.com/Speicherstadt/kontext/blob/main/.agents/skills/checks/SKILL.md). Whatever was skipped goes into the pull request description.

## Every pull request { #jeder-pull-request }

- **One topic:** one pull request, one topic; it carries only its own commits.
- **Cleaning up is part of it (boy-scout rule):** Whatever you notice in the files you touch while working, such as a flaky test, a function that is too long or dead code, is improved in the same pull request.
    - Name it in the description under “Aufgeräumt” (cleaned up).
    - Behavior does not change, and the tests show it; a flaky test is fixed at the cause, not weakened.
    - Not beyond the files you touch.
- **Tests for what changes:**
    - A bug fix starts with a test that fails (if the cause is unclear, skill `fehler-eingrenzen`).
    - The expected value comes from a source independent of the code, such as an example from the standard or a case calculated by hand; a test that computes it the same way as the code can never fail.
- **Desktop and phone:** Playwright tests for what someone does, on the desktop and on the phone (`@phone`).
- **Docs:** the pages in `docs/` that describe the behavior change in the same pull request.
    - In English with the app's terms from `messages/en.json`, short and for humans.
    - Steps for agents belong in a skill, internals of a script in its comments.
    - The README only when an area is added or removed.
- **Changes to the look** with before and after screenshots in the description; the “before” pictures are taken before the first change.
- **App texts** in German and English in `messages/de.json` and `messages/en.json`, none in the code.
- **License:** Every commit carries `Signed-off-by:` (`git commit -s`; from an agent session, see [With AI tools](#ki-werkzeuge)); what that means is in [CONTRIBUTING.md](https://github.com/Speicherstadt/kontext/blob/main/CONTRIBUTING.md).

## Taking something on { #etwas-uebernehmen }

If you want to help build, pick a task on the [board](https://github.com/orgs/Speicherstadt/projects/6):

1. **Pick:** a card from “Geplant” (planned), preferably near the top, because the order is the priority. Issues with the label `einstieg` (good first issue) are good for getting started. A proposal without an issue gets an issue first.
2. **Take it on:** comment a line `/übernehmen` (take on) in the issue, ideally with a short plan below it. The workflow “Übernehmen” assigns the issue to you, moves the card to “In Arbeit” (in progress) and confirms it in the issue; you don't need write access for this. It declines with a reason if the issue is already taken, has no card yet or is already done.
3. **Follow-up and release:** If for 14 days there is neither a pull request with `Refs` or `Umgesetzt` nor a comment from you, the workflow asks in the issue; if nothing comes for seven more days, it removes the assignment and the card goes back to “Geplant”. If you want to stop, comment `/freigeben` (release).
4. **Build:** as described below, with `Umgesetzt #…` in the description and, before “Ready for review”, with the [self-check](#beitraege-annehmen).

## Branches, titles and commits { #branches }

- **Language:** README, ROADMAP, CONTRIBUTING and the docs are in English, with three website pages also in German (`docs/de/`); titles, descriptions, commits and code comments are in German (older comments and commits are English); identifiers are English. Issues: see [Writing issues](#issues-schreiben).
- **Branch:** If you have write access, create the branch in the repository; everyone else in their fork. Nobody pushes directly to `main`, except to repair a red `main` ([Who merges what](#wer-mergt-was)). Before every push, check whether the branch's pull request is still open; if it has been merged, start again from `origin/main`. Otherwise, before the push, `git fetch origin main` and, if needed, rebase onto `origin/main`.
- **Draft:** A pull request stays a draft while it is still being worked on. Collect commits and push them together; the whole organization shares the runners.
- **Title:** `Bereich: was sich ändert (#Issue)` (area: what changes), for example “Export: PDF mit Lesezeichen (#104)”; the number only if there is an issue, and every one from `Umgesetzt #…` belongs in it. The area is one to three words, capitalized, without a period at the end. Pull requests are merged by **squash**; the title becomes the commit on `main`.
- **Description:** On squash it becomes the message of the commit on `main` (repository setting: “Default to pull request title and description”). So it matches the current state until the merge: if a push changes what the pull request does or how it was tested, the description changes with it. It describes the result, not the path.
- **Sections of the description**, where they apply: `## Aufgeräumt` (cleaned up; boy-scout rule), `## Neue Abhängigkeiten` (new dependencies; per package: what for, why your own code is not enough, license, how many packages it brings along), `## Für das Release` (for the release; what someone needs to know or do when updating).
- **Issues in the description:** `Umgesetzt #…` (implemented) when the pull request finishes the issue, otherwise `Refs #…`. Several as a list: `Umgesetzt #12, #13`. Never `Closes` or `Fixes`: GitHub would close the issue at the merge, but users only get it with the release.
- **Commits in the pull request:** in the style of [Conventional Commits](https://www.conventionalcommits.org/de/), in German like the title and description (a recommendation, not checked).

### From issue to release { #vom-issue-zum-release }

The board moves the card forward, never back: issue assigned or pull request with `Refs`/`Umgesetzt` opened → “In Arbeit” (in progress); merged with `Umgesetzt` → “Im nächsten Release” (in the next release); a finished version (not a release candidate) closes the issue with a link to the release → “Erledigt” (done). What the automation doesn't see is handled by the skill `board-pflegen`.

## With AI tools { #ki-werkzeuge }

Working with AI agents is explicitly fine, with any tool. For transparency, it is marked: in the commit with `Co-Authored-By: <Werkzeug oder Modell> <Adresse>`, in the description with a line like “🤖 Generated with <tool>”. Whoever submits the pull request remains responsible for the content. Commits from an agent session carry the `Signed-off-by:` of the person responsible for that session, with name and address, never the tool's ([why](https://github.com/Speicherstadt/kontext/blob/main/CONTRIBUTING.md#license-of-contributions)).

The rules for agents are in [`AGENTS.md`](https://github.com/Speicherstadt/kontext/blob/main/AGENTS.md), the steps for recurring tasks in the skills under `.agents/skills/`. Most of them come from the [Werkbank](https://github.com/Speicherstadt/werkbank) and are the same in all projects; changes to them belong there.

## Automatic rule checks { #automatische-pruefungen }

The workflow “PR-Regeln” (PR rules) from the Werkbank checks every pull request, drafts included, and writes the result as one comment that changes with every push. It is configured in `.github/werkbank.json`.

| Rule | Effect |
| --- | --- |
| Title `Bereich: was sich ändert`, `(#Issue)` for every issue from `Umgesetzt` | Error |
| Issues with `Umgesetzt #…` or `Refs #…`, not `Closes` or `Fixes` | Error |
| New dependency in a `package.json` | Note; without a reason under `## Neue Abhängigkeiten`, error |
| Skills: description at most 320 characters, main part at most 1,500 words, every file under `references/` mentioned; `AGENTS.md` names every skill | Error |
| Code without a change in `docs/`, `fix` commit without a test | Note |
| Function over the limit new or grown, old large file grows noticeably, docs page too long | Note |
| Sensitive paths (`heikel`): merge only after the maintainer's “OK” | Note |
| Pull request from outside: bring a self-check and an independent review | Note |
| At most 400 lines per file (except the old ones in `.checks/large-files.txt`), no import cycles, every page in the accessibility test, every text in both languages, no `let` outside tests (except the old ones in `.checks/let.txt`) | `bun checks` in the CI: error |

Before the push, `bun <werkbank>/werkzeug/pr-regeln/pruefen.ts --titel "…" --beschreibung <datei>` reports the same in under a second (skill `beitrag`).

### When a check fails { #wenn-eine-pruefung-anschlaegt }

For title, issue references and dependencies, the message itself says what to do. A new function, or one that grew over the limit, is split before the merge; a reason in the description is not enough there. For the other notes (code without docs, fix without test, large file, long page): fix it, or the reason is in the description.

## Writing issues { #issues-schreiben }

An issue covers one topic and fits on one or two screens. Issues are written in German; if you don't speak German, English is fine too. Questions belong in the Discussions, confirmed bugs and concrete requests in issues; those go onto the board.

Larger plans and issues from agents are structured into:

- **Anlass** (occasion)
- **Stand** (current state; checked on the current `main`, with links)
- **Vorschlag** (proposal; with limits)
- **Akzeptanzkriterien** (acceptance criteria; three to six checkable points as `- [ ]`)
- **Bezug** (references; related issues, sources)

Agents create issues only when told to; the steps are in the skill `issue-schreiben`.

Labels: the type (`fehler` (bug), `wunsch` (feature request), `frage` (question), `technik` (technical), `doku` (docs)) and `einstieg` (good first issue) for small, well-defined things.

## Accepting contributions { #beitraege-annehmen }

Before a pull request goes into [review](#review), no matter who wrote it, someone who did not write it answers four questions, each with evidence (a place in the diff, a sentence from the source, a rule):

1. **Do we want this?** It fits the project, has an issue (otherwise the maintainer decides first), and the benefit is greater than the lasting burden of every setting, dependency and special case.
2. **Built according to the sources and correct?** Every detail that a source decides (standard, format, reference implementation) is in a comment with its source. Whoever checks reads the source themselves and recalculates a typical case and an edge case against the tests.
3. **The simplest and best solution?** Every part of the diff serves an acceptance criterion or is cleanup; no abstraction with one user, no setting just in case. If a rework replaces a path, the old one goes away, unless a named reason speaks against it. This only counts as a finding with a concretely named better way.
4. **According to our rules?** This page and the project's conventions.

**Self-check:** Contributors answer the four questions themselves before “Ready for review” (skill `beitrag-pruefen`), in a fresh agent or through someone else, and post the result as a comment. After that, they also bring the independent review. For contributors without write access, we check only once both are there. The skill `prs-abarbeiten` works through all open pull requests one after another.

## Review { #review }

Every pull request with code gets an independent **TDD review** before the merge (skill `tdd-review`), every one with Markdown a **docs check** (skill `doku-pruefen`); with both, both run side by side.

1. **Independent:** Whoever wrote the code does not review it. An agent that helped write it starts a new one without this history.
2. **Only with a red test:** Only a test that fails on the state of the pull request is a finding. Style and names are not.
3. **Red → Green:** Test and fix as separate commits on the pull request's branch. Don't weaken tests, don't rewrite contributors' commits.
4. **Green:** Targeted locally, the full suite in the CI. Restart a job only for a recognized infrastructure failure, at most once.

### Rounds { #runden }

One round; a second only if the first brought fixes to the code. Further rounds only after a serious finding, four at most: if a serious finding is still open then, stop and report to the maintainer.

### Docs check { #doku-pruefung }

There is no red test for Markdown: a finding needs a quote and the evidence against it (code, source, another place). The check is whether it is correct, short, and states every rule in only one place.

### Who merges what { #wer-mergt-was }

| Change | Merged |
| --- | --- |
| Everything after review with green CI | by squash, by the maintainer or, with their consent, by a collaborator |
| Sensitive (`heikel` in `.github/werkbank.json`) | only after an “OK” from the maintainer on a short summary with a source |
| Without an issue (except a fix for a vulnerability), a fundamental decision, declining | the maintainer decides first |
| Release | only after an explicit “OK” from the maintainer (skill `release`) |
| Repair of a red `main` | directly on `main`, by the maintainer or on their instruction: only what makes the check green again, no test weakened |
| Red CI caused by the pull request, code without TDD review, Markdown without docs check | not |
