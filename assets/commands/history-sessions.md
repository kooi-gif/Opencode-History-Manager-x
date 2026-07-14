---
description: List saved sessions for a specific project from the global history store.
---

The user wants to inspect saved sessions for this project or keyword: `$ARGUMENTS`

Steps:
1. Read `~/.config/opencode/history/projects.json`.
2. Identify the target project using the current workspace first, and if needed use `$ARGUMENTS` as a project name or key filter.
3. Read that project's session index from the `indexPath` stored in `projects.json`.
4. Return a concise newest-first session list.

For each session include:
- session id
- updated time
- event count
- title

If no project matches, ask a short follow-up question.
