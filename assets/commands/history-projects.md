---
description: List all projects that have saved opencode history on this machine.
---

Read `~/.config/opencode/history/projects.json`.

Return a concise list of projects ordered from newest to oldest.

For each project include:
- project name
- project key
- last updated time
- session count
- latest session title

If the user typed extra arguments, use them as a filter keyword against project name, project key, or root path: `$ARGUMENTS`

If the file does not exist, say there are no saved project histories yet.
