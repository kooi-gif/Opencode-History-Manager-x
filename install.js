const fs = require("node:fs/promises")
const path = require("node:path")
const os = require("node:os")

const sourceRoot = __dirname
const assetsRoot = path.join(sourceRoot, "assets")
const skillsRoot = path.join(sourceRoot, "skills")
const homeDir = os.homedir()
const targetRoot = path.join(homeDir, ".config", "opencode")
const agentsAbsolutePath = path.join(targetRoot, "AGENTS.md")
const skillsAbsoluteDir = path.join(targetRoot, "skills")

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

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true })
}

async function copyRecursive(source, target) {
  const stat = await fs.stat(source)
  if (stat.isDirectory()) {
    await ensureDir(target)
    const entries = await fs.readdir(source)
    for (const entry of entries) {
      await copyRecursive(path.join(source, entry), path.join(target, entry))
    }
    return
  }

  await ensureDir(path.dirname(target))
  await fs.copyFile(source, target)
}

function ensureInstructionsEntry(text, agentsPath) {
  if (text.includes(agentsPath)) return text

  const instructionsMatch = text.match(/"instructions"\s*:\s*\[(.*?)\]/s)
  if (instructionsMatch) {
    const full = instructionsMatch[0]
    const inner = instructionsMatch[1].trim()
    const nextInner = inner ? `${inner},\n    ${JSON.stringify(agentsPath)}` : `\n    ${JSON.stringify(agentsPath)}\n  `
    return text.replace(full, `"instructions": [${nextInner}]`)
  }

  const schemaMatch = text.match(/"\$schema"\s*:\s*"[^"]+"\s*,?/)
  if (schemaMatch) {
    const insertAfter = schemaMatch[0]
    const comma = insertAfter.trim().endsWith(",") ? "" : ","
    return text.replace(insertAfter, `${insertAfter}${comma}\n  "instructions": [\n    ${JSON.stringify(agentsPath)}\n  ],`)
  }

  const braceIndex = text.indexOf("{")
  if (braceIndex >= 0) {
    return `${text.slice(0, braceIndex + 1)}\n  "instructions": [\n    ${JSON.stringify(agentsPath)}\n  ],${text.slice(braceIndex + 1)}`
  }

  return `{
  "$schema": "https://opencode.ai/config.json",
  "instructions": [
    ${JSON.stringify(agentsPath)}
  ]
}\n`
}

function ensureSkillsEntry(text, skillsDir) {
  const entry = JSON.stringify(skillsDir)
  if (text.includes(entry)) return text

  const skillsMatch = text.match(/"skills"\s*:\s*\{[^}]*\}/s)
  if (skillsMatch) {
    const full = skillsMatch[0]
    if (full.includes('"paths"')) {
      const pathsMatch = full.match(/"paths"\s*:\s*\[(.*?)\]/s)
      if (pathsMatch) {
        const inner = pathsMatch[1].trim()
        if (inner.includes(entry)) return text
        const nextInner = inner ? `${inner},\n        ${entry}` : `\n        ${entry}\n      `
        return text.replace(full, full.replace(pathsMatch[0], `"paths": [${nextInner}]`))
      }
    }
    const closeBrace = full.lastIndexOf("}")
    const prefix = full.slice(0, closeBrace)
    return text.replace(full, `${prefix.trimEnd()},\n    "paths": [\n      ${entry}\n    ]\n  }`)
  }

  const instructionsIndex = text.search(/"instructions"\s*:/)
  if (instructionsIndex >= 0) {
    const beforeInstructions = text.slice(0, instructionsIndex)
    const fromInstructions = text.slice(instructionsIndex)
    const match = fromInstructions.match(/"[^"]+"\s*:\s*\[.*?\],?\s*/s)
    if (match) {
      const fullMatch = match[0]
      if (!beforeInstructions.includes('"skills"')) {
        return `${beforeInstructions}  "skills": {\n    "paths": [\n      ${entry}\n    ]\n  },\n${fromInstructions}`
      }
    }
  }

  const lastBrace = text.lastIndexOf("}")
  if (lastBrace >= 0 && !text.includes('"skills"')) {
    return `${text.slice(0, lastBrace).trimEnd()},\n  "skills": {\n    "paths": [\n      ${entry}\n    ]\n  }\n${text.slice(lastBrace)}`
  }

  return text
}

async function ensureConfig() {
  const configPath = path.join(targetRoot, "opencode.jsonc")

  let text = ""
  try {
    text = await fs.readFile(configPath, "utf8")
  } catch {
    text = `{
  "$schema": "https://opencode.ai/config.json"
}\n`
  }

  const next = ensureSkillsEntry(
    ensureInstructionsEntry(text, agentsPathInConfig),
    skillsDirInConfig
  )
  await fs.writeFile(configPath, next, "utf8")
}

async function main() {
  await ensureDir(targetRoot)
  await copyRecursive(path.join(assetsRoot, "plugins"), path.join(targetRoot, "plugins"))
  await copyRecursive(path.join(assetsRoot, "commands"), path.join(targetRoot, "commands"))
  await copyRecursive(path.join(assetsRoot, "AGENTS.md"), path.join(targetRoot, "AGENTS.md"))
  await copyRecursive(skillsRoot, path.join(targetRoot, "skills"))
  await ensureDir(path.join(targetRoot, "history"))
  await ensureConfig()

  process.stdout.write([
    "Installed global opencode history plugin.",
    `Target: ${targetRoot}`,
    "Restart opencode to activate the plugin, commands, and skills.",
  ].join("\n"))
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`)
  process.exit(1)
})
