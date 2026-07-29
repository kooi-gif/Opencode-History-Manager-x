---
name: resume-session
description: Use when the user wants to continue a previous conversation, check saved history, or restore workspace context. Keywords: continue, resume, history, session, previous, load history, what was I doing, last session.
---

# Resume Session

## When to use

Use this skill when the user says things like:

- "继续之前的对话"
- "我之前在做什么"
- "恢复上次会话"
- "看看历史记录"
- "把某条历史加载进来"
- "continue / resume / load history"
- "what was I working on"

## Steps

1. Read `AGENTS.md` (project or global) to understand the current workspace purpose
2. Check the global history store at `~/.config/opencode/history/projects.json`
3. Identify the current project and list recent sessions
4. Tell the user:
   - Which project they are in
   - How many saved sessions exist
   - The most recent session title and time
5. If the user wants to load a specific session, use `/history-load <session-id>`
6. If the user just wants to know "what was I doing", summarize the latest session's context from its `summary.md`

## Context recovery

Always include in your response:
- Current project name
- Last active session time and title
- Suggested next steps based on saved context

## Notes

- History is auto-saved by the global-history plugin
- Sessions are stored under `~/.config/opencode/history/projects/<project-key>/sessions/`
- Use `/history-projects` to list all projects
- Use `/history-sessions` to list sessions for the current project
