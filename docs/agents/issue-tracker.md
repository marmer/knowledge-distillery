# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues in `marmer/knowledge-distillery`. Use the [`gh`](https://cli.github.com/) CLI for all operations. Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies (`--body-file -`).
- **Read an issue**: `gh issue view <number> --comments`. Use `--json title,body,labels,comments` for machine-readable output. Fällt `gh issue view` mit einem GraphQL-Fehler zu Projects (classic) aus, `--json` verwenden.
- **List issues**: `gh issue list --json number,title,labels` with appropriate `--label` filters.
- **Comment on an issue**: `gh issue comment <number> --body "..."`.
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`. Multiple labels can be comma-separated.
- **Close**: `gh issue close <number> --comment "..."` (mit Abschlusskommentar) oder ohne `--comment`.
- **Pull requests**: `gh pr create`, `gh pr view`, `gh pr comment`, `gh pr checks`, `gh pr merge`.

## Pull Requests: überwachen, mergen, abschließen

`main` ist per Ruleset geschützt: nur per PR, Required Check `ci-ok`, Squash-Merge, Auto-Merge an, kein Force-Push, kein direkter Push. Die Gate-Pipeline ist in ADR 0010 beschrieben.

1. Branch pushen, PR mit `gh pr create --base main` anlegen (Body mit `Closes #<nr>`, GitHub schließt das Ticket beim Merge).
2. Auto-Merge anschalten: `gh pr merge <nr> --auto --squash`. GitHub merged, sobald `ci-ok` grün ist.
3. Den PR überwachen: `gh pr checks <nr> --watch` bis zum Merge. Bei Rot nachsteuern: Log des roten Jobs lesen (`gh run view <run> --log-failed`), Fix committen und pushen (kein Force-Push; bei Konflikt `main` einmergen). Der Auto-Merge bleibt dabei aktiv.
4. Abschluss: `tests/pr-abschliessen.sh <pr> <ticket>` schaltet Auto-Merge an (falls noch nicht), wartet auf `state: MERGED`, schließt das Ticket (nur bei `MERGED`, nicht nach dem Exit-Code eines Befehls) und zieht das lokale `main` per ff auf `origin/main`. Ein Retry nach frischem Push ist nicht nötig.

## Specs

A spec is a GitHub issue titled `Spec: <topic>` that carries the labels `Spec` and `ready-for-agent`.

- **Create a spec**: `gh issue create --title "Spec: ..." --label "Spec,ready-for-agent" --body "..."`.
- **When a skill says "publish the spec"** (for example `/to-spec`, which applies only `ready-for-agent`), add the `Spec` label and the title prefix yourself: this rule applies on top of the skill.
- **Tickets cut from a spec** (`/to-tickets`) link to it in a `## Parent` section and carry `ready-for-agent`, not `Spec`.
- **List specs**: `gh issue list --label Spec`.
- **Link tickets as sub-issues**: Tickets cut from a spec are linked to it as native GitHub sub-issues (GraphQL mutation `addSubIssue`; in the web UI under "Sub-issues"). The `## Parent` section stays in the ticket for readability, but the sub-issue relation is the machine-readable link to the spec.
- **Closing rule**: A spec closes only when all of its sub-issues are closed. Otherwise its closing comment lists the open follow-up tickets explicitly by number (e.g. "Offen: #45, #46").
- **implement-spec**: A run may take a closed spec as its target as long as the spec still has open sub-issues. It determines the task graph from the sub-issue relations (GraphQL field `subIssues`), not from a free-text search for `## Parent`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external pull requests as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh pr list --json number,title,author,authorAssociation`, then keep only PRs whose `authorAssociation` is not `OWNER`/`MEMBER`/`COLLABORATOR` (a contributor's PR, not a maintainer's in-flight work).
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub numbers issues and PRs in one shared sequence, so `#42` is either an issue or a PR; `gh issue view 42` and `gh pr view 42` tell them apart.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Run `gh issue view <number> --comments`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue carrying `Part of #<map>` at the top of its body and labels `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: a `Blocked by: #<n>, #<n>` line at the top of the body (GitHub's native issue dependencies may be used where available, but the line is the canonical representation for skills). A ticket is unblocked when every blocker is closed.
- **Frontier query**: `gh issue list --json number,title,body,assignees` scoped to the map's children (`Part of #<map>`), drop any with an open blocker in the `Blocked by` line or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
