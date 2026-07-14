# Global History Guide

This global opencode configuration automatically saves history for every workspace opened on this machine.

## History Store

- Location: `~/.config/opencode/history/`
- Project index: `~/.config/opencode/history/projects.json`
- Per-project session index: `~/.config/opencode/history/projects/<project-key>/sessions.json`
- Per-session files: `~/.config/opencode/history/projects/<project-key>/sessions/<session-id>/`

## Available Commands

- `/history-projects`: list all projects that currently have saved history
- `/history-sessions`: list saved sessions for the current project or a specified project
- `/history-load <session-id>`: load one saved session into the current conversation context

## Behavior

- History is saved automatically as events occur
- History is grouped by project and then by session
- Loading a saved history reads it into the current conversation context
- This does not switch the opencode UI to an old native conversation thread unless opencode itself exposes a thread-switch API
