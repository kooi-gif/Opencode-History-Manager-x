---
description: Load a saved session from the global history store into the current conversation context.
---

The user wants to load this saved history into the current conversation context: `$ARGUMENTS`

Steps:
1. Read `~/.config/opencode/history/projects.json`.
2. Resolve the target project from the current workspace first. If `$ARGUMENTS` includes a project key or name, use that when needed.
3. Read the target project's session index from the stored `indexPath`.
4. Identify the requested session id. If it is missing or ambiguous, ask a short follow-up question.
5. Read the corresponding `summaryPath` and `rawPath`.
6. Summarize the important context into the current conversation.
7. Clearly state that the saved history has been read into the current chat context, but this does not switch the opencode UI to a native old thread.

Focus on:
- goal of that earlier session
- important files, commands, or decisions
- unresolved items if any
