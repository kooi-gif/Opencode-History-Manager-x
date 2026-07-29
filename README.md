# opencode-history-manager

中文 | [English](#english)

让 `opencode` 具备真正可持续使用的全局历史管理能力。

安装一次，重启 `opencode`，以后你打开任意工作区时，历史都会自动保存到本机全局目录，并且你可以直接在 `opencode` 里查询有哪些项目历史、有哪些会话历史，以及把旧历史读取回当前对话上下文。

## 核心能力

- 对任意 `opencode` 工作区自动保存历史
- 按项目和会话归档历史记录
- 通过命令查看当前有哪些项目有历史
- 查看某个项目下有哪些会话历史
- 把一条旧历史加载进当前对话上下文
- 一次安装，全局生效

## 命令

- `/history-projects`
- `/history-sessions`
- `/history-load <session-id>`

## 安装

方式 1:

```bash
node install.js
```

方式 2:

```bash
npm run install:opencode
```

安装完成后，重启 `opencode`。

## 卸载

```bash
npm run uninstall:opencode
```

卸载会移除插件、命令文件和 `AGENTS.md`，但会保留已经保存下来的历史数据目录 `~/.config/opencode/history/`。

## 使用流程

1. 安装这个仓库
2. 重启 `opencode`
3. 打开任意项目并正常聊天
4. 用 `/history-projects` 查看有哪些项目历史
5. 用 `/history-sessions` 查看当前项目的历史会话
6. 用 `/history-load <session-id>` 把某条历史加载到当前对话

## 安装后会写入什么

安装脚本会把这些文件复制到 `~/.config/opencode/`：

- `plugins/global-history.mjs` (ESM)
- `commands/history-projects.md`
- `commands/history-sessions.md`
- `commands/history-load.md`
- `AGENTS.md`

它还会尽量自动更新 `opencode.jsonc`，把 `~/.config/opencode/AGENTS.md` 加进 `instructions`。

## 历史存储结构

```text
~/.config/opencode/
├── AGENTS.md
├── commands/
│   ├── history-load.md
│   ├── history-projects.md
│   └── history-sessions.md
├── history/
│   ├── projects.json
│   └── projects/
│       └── <project-key>/
│           ├── sessions.json
│           └── sessions/
│               └── <session-id>/
│                   ├── raw.json
│                   └── summary.md
└── plugins/
    └── global-history.mjs
```

## 适合什么场景

- 你经常同时开多个项目，希望以后能回看每个项目的历史上下文
- 你希望 `opencode` 帮你回答“我之前在哪个项目里做过这个事”
- 你希望把旧对话的重要上下文重新加载到当前会话里继续工作

## 限制

`/history-load` 的作用是把历史读进当前对话上下文。

它不是把 `opencode` 的 UI 真正切换到旧线程窗口。除非 `opencode` 官方以后开放会话切换 API，否则这一点不能由插件直接实现。

## 仓库结构

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.md
│   │   └── feature_request.md
│   └── PULL_REQUEST_TEMPLATE.md
├── assets/
│   ├── AGENTS.md
│   ├── commands/
│   │   ├── history-load.md
│   │   ├── history-projects.md
│   │   └── history-sessions.md
│   └── plugins/
│       └── global-history.mjs
├── install.js
├── uninstall.js
├── package.json
└── README.md
```

## 说明

- 这是全局插件，不是项目内插件
- 历史数据保存在当前机器本地
- 修改安装内容后需要重启 `opencode`

## English

`opencode-history-manager` adds global history management to `opencode`.

Install it once, restart `opencode`, and every workspace you open on this machine will automatically save structured history into a global store.

You can then ask `opencode` which projects have saved history, inspect the sessions for a project, and load an older session back into the current conversation context.

### Capabilities

- Auto-save history for any `opencode` workspace
- Organize history by project and session
- List projects with saved history
- List sessions for the current project
- Load one saved session into the current chat context
- Install once and use globally

### Commands

- `/history-projects`
- `/history-sessions`
- `/history-load <session-id>`

### Install

```bash
node install.js
```

or:

```bash
npm run install:opencode
```

Restart `opencode` after installation.

### Uninstall

```bash
npm run uninstall:opencode
```

This removes the installed plugin, commands, and `AGENTS.md`, but preserves saved history data under `~/.config/opencode/history/`.

### Limitation

`/history-load` loads saved context into the current conversation.

It does not switch the `opencode` UI to an old native thread unless `opencode` exposes a session-switch API in the future.
