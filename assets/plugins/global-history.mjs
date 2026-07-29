import { mkdir, writeFile, readFile } from "node:fs/promises"
import path from "node:path"

const HISTORY_ROOT_DIR = "history"
const PROJECTS_DIR = "projects"
const SESSIONS_DIR = "sessions"
const PROJECT_INDEX_FILE = "projects.json"
const SESSION_INDEX_FILE = "sessions.json"
const RAW_FILE = "raw.json"
const SUMMARY_FILE = "summary.md"
const MAX_EVENTS = 300
const MAX_PROJECT_SESSIONS = 200
const MAX_PROJECTS = 500
const PLUGIN_LABEL = "[opencode-global-history]"

function toIso(value = new Date()) {
  try {
    return new Date(value).toISOString()
  } catch {
    return new Date().toISOString()
  }
}

function safeStringify(value) {
  try {
    return JSON.stringify(value, null, 2)
  } catch (error) {
    return JSON.stringify({
      error: "Failed to serialize value",
      message: error instanceof Error ? error.message : String(error),
    }, null, 2)
  }
}

function trimText(value, max = 600) {
  const text = String(value || "").replace(/\s+/g, " ").trim()
  if (!text) return ""
  return text.length > max ? `${text.slice(0, max)}...` : text
}

function slugify(value) {
  return (
    String(value || "unknown")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "unknown"
  )
}

function makeId() {
  const stamp = toIso().replace(/[:.]/g, "-")
  const random = Math.random().toString(36).slice(2, 8)
  return `${stamp}-${random}`
}

function getProjectRoot(project) {
  if (!project) return process.cwd()
  if (typeof project === "string") return project
  if (typeof project.root === "string") return project.root
  if (typeof project.path === "string") return project.path
  return process.cwd()
}

function collectText(value, output = []) {
  if (value == null) return output
  if (typeof value === "string") {
    const text = trimText(value)
    if (text) output.push(text)
    return output
  }
  if (Array.isArray(value)) {
    for (const item of value) collectText(item, output)
    return output
  }
  if (typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (["content", "text", "summary", "title", "message", "prompt"].includes(key)) {
        collectText(item, output)
      }
    }
  }
  return output
}

function buildRecentEntries(events) {
  const recent = []
  for (let i = events.length - 1; i >= 0 && recent.length < 12; i -= 1) {
    const event = events[i]
    const texts = collectText(event.payload)
    if (texts.length === 0) continue
    recent.push({
      type: event.type,
      at: event.at,
      text: texts[0],
    })
  }
  return recent.reverse()
}

function buildTitle(events) {
  const recent = buildRecentEntries(events)
  return trimText(recent[0]?.text || "Untitled session", 100)
}

function buildSummary(projectName, sessionId, events) {
  const recent = buildRecentEntries(events)
  const lines = [
    "# Session Summary",
    "",
    `- Project: ${projectName}`,
    `- Session ID: ${sessionId}`,
    `- Updated: ${toIso()}`,
    `- Event count: ${events.length}`,
    "",
    "## Recent Context",
    "",
  ]

  if (recent.length === 0) {
    lines.push("No text content was extracted from recent events yet.")
  } else {
    for (const item of recent) {
      lines.push(`- [${item.at}] ${item.type}: ${item.text}`)
    }
  }

  lines.push("", "## Notes", "", "This file is maintained automatically by the global-history plugin.")
  return `${lines.join("\n")}\n`
}

async function readJson(filePath, fallback) {
  try {
    const text = await readFile(filePath, "utf8")
    return JSON.parse(text)
  } catch {
    return fallback
  }
}

function logPersistError(context, error) {
  const message = error instanceof Error ? error.message : String(error)
  const stack = error instanceof Error ? error.stack : undefined
  process.stderr.write(`${PLUGIN_LABEL} persist failed (${context}): ${message}\n`)
  if (stack) {
    process.stderr.write(`${stack}\n`)
  }
}

const plugin = async ({ project, directory }) => {
  const configRoot = directory
  const historyRoot = path.join(configRoot, HISTORY_ROOT_DIR)
  const projectRoot = getProjectRoot(project)
  const projectName = path.basename(projectRoot)
  const projectKey = `${slugify(projectName)}-${slugify(projectRoot)}`
  const sessionId = makeId()

  const projectsRoot = path.join(historyRoot, PROJECTS_DIR)
  const projectHistoryRoot = path.join(projectsRoot, projectKey)
  const sessionRoot = path.join(projectHistoryRoot, SESSIONS_DIR, sessionId)
  const globalProjectIndexPath = path.join(historyRoot, PROJECT_INDEX_FILE)
  const projectSessionIndexPath = path.join(projectHistoryRoot, SESSION_INDEX_FILE)

  let events = []
  let writeInFlight = null
  let hasLoggedSessionDirError = false
  let hasLoggedProjectDirError = false

  async function persist() {
    try {
      await mkdir(sessionRoot, { recursive: true })
    } catch (error) {
      if (!hasLoggedSessionDirError) {
        logPersistError(`mkdir ${sessionRoot}`, error)
        hasLoggedSessionDirError = true
      }
      throw error
    }

    try {
      await mkdir(projectHistoryRoot, { recursive: true })
    } catch (error) {
      if (!hasLoggedProjectDirError) {
        logPersistError(`mkdir ${projectHistoryRoot}`, error)
        hasLoggedProjectDirError = true
      }
      throw error
    }

    const updatedAt = toIso()
    const title = buildTitle(events)
    const summary = buildSummary(projectName, sessionId, events)
    const snapshot = {
      id: sessionId,
      project: {
        key: projectKey,
        name: projectName,
        root: projectRoot,
      },
      updatedAt,
      eventCount: events.length,
      events,
    }

    await writeFile(path.join(sessionRoot, RAW_FILE), safeStringify(snapshot), "utf8")
    await writeFile(path.join(sessionRoot, SUMMARY_FILE), summary, "utf8")

    const sessionIndex = await readJson(projectSessionIndexPath, {
      updatedAt,
      project: snapshot.project,
      sessions: [],
    })
    const nextSessions = sessionIndex.sessions.filter((item) => item.id !== sessionId)
    nextSessions.unshift({
      id: sessionId,
      title,
      updatedAt,
      eventCount: events.length,
      rawPath: path.join(sessionRoot, RAW_FILE),
      summaryPath: path.join(sessionRoot, SUMMARY_FILE),
    })
    sessionIndex.updatedAt = updatedAt
    sessionIndex.project = snapshot.project
    sessionIndex.sessions = nextSessions.slice(0, MAX_PROJECT_SESSIONS)
    await writeFile(projectSessionIndexPath, safeStringify(sessionIndex), "utf8")

    const globalProjects = await readJson(globalProjectIndexPath, { updatedAt, projects: [] })
    const nextProjects = globalProjects.projects.filter((item) => item.key !== projectKey)
    nextProjects.unshift({
      key: projectKey,
      name: projectName,
      root: projectRoot,
      updatedAt,
      sessionCount: sessionIndex.sessions.length,
      latestSessionId: sessionId,
      latestTitle: title,
      indexPath: projectSessionIndexPath,
    })
    globalProjects.updatedAt = updatedAt
    globalProjects.projects = nextProjects.slice(0, MAX_PROJECTS)
    await writeFile(globalProjectIndexPath, safeStringify(globalProjects), "utf8")
  }

  function schedulePersist() {
    if (writeInFlight) return writeInFlight
    writeInFlight = Promise.resolve()
      .then(() => persist())
      .catch((error) => {
        logPersistError(`session ${sessionId}`, error)
      })
      .finally(() => {
        writeInFlight = null
      })
    return writeInFlight
  }

  async function captureEvent(type, input) {
    events.push({
      at: toIso(),
      type,
      payload: input,
    })
    if (events.length > MAX_EVENTS) {
      events = events.slice(-MAX_EVENTS)
    }
    await schedulePersist()
  }

  return {
    event: async (input) => {
      await captureEvent(input?.type || "unknown", input)
    },
    "experimental.session.compacting": async (input) => {
      await captureEvent("experimental.session.compacting", input)
    },
  }
}

export default plugin
