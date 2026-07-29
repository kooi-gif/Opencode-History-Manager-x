const fs = require("node:fs/promises")
const path = require("node:path")
const os = require("node:os")

const homeDir = os.homedir()
const targetRoot = path.join(homeDir, ".config", "opencode")
const agentsAbsolutePath = path.join(targetRoot, "AGENTS.md")
const skillsAbsoluteDir = path.join(targetRoot, "skills")
const pluginFile = "global-history.mjs"
const skillDirName = "resume-session"

function toTildePath(absolutePath) {
  if (process.platform === "win32") {
    return absolutePath
  }
  const home = os.homedir()
  if (home && (absolutePath === home || absolutePath.startsWith(home + path.sep))) {
    return absolutePath.replace(home, "~")
  }
  return absolutePath
}

const agentsPathInConfig = toTildePath(agentsAbsolutePath)
const skillsDirInConfig = toTildePath(skillsAbsoluteDir)

async function removeIfExists(target) {
  await fs.rm(target, { recursive: true, force: true })
}

function extractPathStrings(text) {
  const paths = []
  const arrayMatches = text.matchAll(/"(?:instructions|paths)"\s*:\s*\[(.*?)\]/gs)
  for (const arrayMatch of arrayMatches) {
    const inner = arrayMatch[1]
    const stringRe = /"([^"\\]*(?:\\.[^"\\]*)*)"/g
    let m
    while ((m = stringRe.exec(inner)) !== null) paths.push(m[1])
  }
  return paths
}

function resolveConfigPath(p) {
  if (!p) return null
  if (p === "~") return os.homedir()
  if (p.startsWith("~/") || p.startsWith("~\\")) {
    return path.join(os.homedir(), p.slice(2))
  }
  return p
}

function isPathReferenced(text, absolutePath) {
  if (!text) return false
  const target = path.normalize(absolutePath)
  for (const candidate of extractPathStrings(text)) {
    const resolved = resolveConfigPath(candidate)
    if (resolved && path.normalize(resolved) === target) return true
  }
  return false
}

function removeInstructionsEntry(text, agentsPath) {
  const instructionsMatch = text.match(/"instructions"\s*:\s*\[(.*?)\]/s)
  if (!instructionsMatch) return text

  const full = instructionsMatch[0]
  const items = instructionsMatch[1]
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => item !== JSON.stringify(agentsPath))

  const next = items.length > 0
    ? `"instructions": [\n    ${items.join(",\n    ")}\n  ]`
    : "\"instructions\": []"

  return text.replace(full, next)
}

function removeSkillsEntry(text, skillsDir) {
  const entry = JSON.stringify(skillsDir)

  const skillsMatch = text.match(/"skills"\s*:\s*\{[^}]*\}[,\s]*/s)
  if (!skillsMatch) return text

  const block = skillsMatch[0]
  if (!block.includes(entry)) return text

  const pathsMatch = block.match(/"paths"\s*:\s*\[(.*?)\]/s)
  if (!pathsMatch) return text

  const items = pathsMatch[1]
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => item !== entry)

  if (items.length > 0) {
    return text.replace(pathsMatch[0], `"paths": [\n      ${items.join(",\n      ")}\n    ]`)
  }

  const cleaned = block.replace(/"skills"\s*:\s*\{[^}]*\}[,\s]*/s, "")
  return text.replace(skillsMatch[0], cleaned)
}

async function cleanupConfig() {
  const configPath = path.join(targetRoot, "opencode.jsonc")

  try {
    const text = await fs.readFile(configPath, "utf8")
    const next = removeSkillsEntry(removeInstructionsEntry(text, agentsPathInConfig), skillsDirInConfig)
    await fs.writeFile(configPath, next, "utf8")
    return next
  } catch {
    return null
  }
}

async function main() {
  await removeIfExists(path.join(targetRoot, "plugins", pluginFile))
  await removeIfExists(path.join(targetRoot, "commands", "history-projects.md"))
  await removeIfExists(path.join(targetRoot, "commands", "history-sessions.md"))
  await removeIfExists(path.join(targetRoot, "commands", "history-load.md"))
  await removeIfExists(path.join(skillsAbsoluteDir, skillDirName))
  await removeIfExists(path.join(targetRoot, "AGENTS.md.bak"))

  const updatedConfigText = await cleanupConfig()

  if (updatedConfigText && !isPathReferenced(updatedConfigText, agentsPathInConfig)) {
    await removeIfExists(agentsAbsolutePath)
  }

  process.stdout.write([
    "Removed global opencode history plugin files.",
    `Target: ${targetRoot}`,
    "Saved history data under ~/.config/opencode/history/ was preserved.",
    updatedConfigText && isPathReferenced(updatedConfigText, agentsPathInConfig)
      ? "AGENTS.md kept because other config entries still reference it."
      : "AGENTS.md was removed because no other config entries reference it.",
  ].join("\n"))
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`)
  process.exit(1)
})
