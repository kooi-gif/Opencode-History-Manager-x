// Self-contained sandbox test. Does not touch the user's real ~/.config/opencode/.
// Verifies: ESM plugin shape, install layout, uninstall defensive behavior, runtime writes, error logging.

const { spawnSync } = require("node:child_process")
const path = require("node:path")
const fs = require("node:fs/promises")
const fsSync = require("node:fs")
const os = require("node:os")
const { pathToFileURL } = require("node:url")
const assert = require("node:assert/strict")

const IS_WIN = process.platform === "win32"

const PACKAGE_ROOT = __dirname.replace(/[\\/]test$/, "")
const SANDBOX_ROOT = path.join(PACKAGE_ROOT, "test", "sandbox-home")
const FAKE_HOME = path.join(PACKAGE_ROOT, "test", "fake-home")

const results = []
function record(name, ok, detail = "") {
  results.push({ name, ok, detail })
  const tag = ok ? "PASS" : "FAIL"
  process.stdout.write(`[${tag}] ${name}${detail ? `  -- ${detail}` : ""}\n`)
}

async function exists(p) {
  try { await fs.access(p); return true } catch { return false }
}

async function readJson(p) {
  return JSON.parse(await fs.readFile(p, "utf8"))
}

async function setupSandbox() {
  await fs.rm(FAKE_HOME, { recursive: true, force: true })
  await fs.mkdir(path.join(FAKE_HOME, ".config", "opencode"), { recursive: true })

  // Pre-existing opencode.jsonc that mimics a user with their own instructions
  const initialConfig = {
    $schema: "https://opencode.ai/config.json",
    instructions: ["~/AGENTS.md"],
  }
  await fs.writeFile(
    path.join(FAKE_HOME, ".config", "opencode", "opencode.jsonc"),
    JSON.stringify(initialConfig, null, 2) + "\n"
  )
}

function runScript(scriptName) {
  const isWin = process.platform === "win32"
  const env = { ...process.env }
  if (isWin) {
    env.USERPROFILE = FAKE_HOME
  } else {
    env.HOME = FAKE_HOME
  }

  const result = spawnSync(process.execPath, [path.join(PACKAGE_ROOT, scriptName)], {
    env,
    encoding: "utf8",
    cwd: PACKAGE_ROOT,
  })
  return result
}

async function testInstall() {
  await setupSandbox()
  const result = runScript("install.js")
  if (result.status !== 0) {
    record("install.js exits 0", false, result.stderr || result.stdout)
    return false
  }
  record("install.js exits 0", true, result.stdout.split("\n")[0] || "")

  const opencodeRoot = path.join(FAKE_HOME, ".config", "opencode")
  const expected = [
    "plugins/global-history.mjs",
    "commands/history-projects.md",
    "commands/history-sessions.md",
    "commands/history-load.md",
    "AGENTS.md",
    "skills/resume-session/SKILL.md",
    "history",
  ]
  for (const rel of expected) {
    const ok = await exists(path.join(opencodeRoot, rel))
    record(`install: created ${rel}`, ok)
  }

  // old .js plugin must NOT exist
  const oldJsExists = await exists(path.join(opencodeRoot, "plugins", "global-history.js"))
  record("install: did not leave legacy .js plugin", !oldJsExists)

  // AGENTS.md must match assets/AGENTS.md content
  const installed = await fs.readFile(path.join(opencodeRoot, "AGENTS.md"), "utf8")
  const source = await fs.readFile(path.join(PACKAGE_ROOT, "assets", "AGENTS.md"), "utf8")
  record("install: AGENTS.md copied verbatim", installed === source)

  // opencode.jsonc should now include our AGENTS.md path in instructions.
  // On Windows the tilde is not resolved by opencode, so we emit the absolute path.
  // On Unix we emit the tilde path. The test accepts both as long as one resolves
  // to the same absolute file we installed.
  const cfg = await readJson(path.join(opencodeRoot, "opencode.jsonc"))
  const expectedAgentsAbs = path.join(opencodeRoot, "AGENTS.md")
  const tildeAgents = "~/.config/opencode/AGENTS.md"
  const resolvedTilde = path.join(os.homedir(), ".config", "opencode", "AGENTS.md")
  const instructionsMatch = Array.isArray(cfg.instructions) && cfg.instructions.some((p) => {
    const np = path.normalize(p)
    return np === path.normalize(expectedAgentsAbs) || np === path.normalize(resolvedTilde) || np === tildeAgents
  })
  record("install: instructions contains our AGENTS path", instructionsMatch, `instructions=${JSON.stringify(cfg.instructions)}`)

  // original user entry preserved
  const preservesUserEntry = Array.isArray(cfg.instructions) && cfg.instructions.includes("~/AGENTS.md")
  record("install: preserves user pre-existing instructions", preservesUserEntry)

  // skills.paths should now include the skills dir
  const skillsPaths = cfg.skills?.paths
  const expectedSkillsAbs = path.join(opencodeRoot, "skills")
  const tildeSkills = "~/.config/opencode/skills"
  const resolvedTildeSkills = path.join(os.homedir(), ".config", "opencode", "skills")
  const skillsMatch = Array.isArray(skillsPaths) && skillsPaths.some((p) => {
    const np = path.normalize(p)
    return np === path.normalize(expectedSkillsAbs) || np === path.normalize(resolvedTildeSkills) || np === tildeSkills
  })
  record("install: skills.paths contains our skills dir", skillsMatch, `paths=${JSON.stringify(skillsPaths)}`)

  return true
}

async function testUninstallKeepsAgentsWhenReferenced() {
  // Add a second reference to AGENTS.md so the uninstall should NOT delete the file.
  // We add it as the tilde form (which on any platform resolves to the same file).
  const opencodeRoot = path.join(FAKE_HOME, ".config", "opencode")
  const configPath = path.join(opencodeRoot, "opencode.jsonc")
  const cfg = await readJson(configPath)
  cfg.instructions = [...(cfg.instructions || []), "~/.config/opencode/AGENTS.md"]
  await fs.writeFile(configPath, JSON.stringify(cfg, null, 2) + "\n")

  const result = runScript("uninstall.js")
  if (result.status !== 0) {
    record("uninstall.js exits 0", false, result.stderr || result.stdout)
    return false
  }
  record("uninstall.js exits 0", true)

  const agentsStillThere = await exists(path.join(opencodeRoot, "AGENTS.md"))
  record("uninstall: AGENTS.md kept when other references exist", agentsStillThere)

  // Plugin/commands should be removed
  const pluginGone = !(await exists(path.join(opencodeRoot, "plugins", "global-history.mjs")))
  const cmdsGone =
    !(await exists(path.join(opencodeRoot, "commands", "history-projects.md"))) &&
    !(await exists(path.join(opencodeRoot, "commands", "history-sessions.md"))) &&
    !(await exists(path.join(opencodeRoot, "commands", "history-load.md")))
  record("uninstall: removed plugin file", pluginGone)
  record("uninstall: removed command files", cmdsGone)

  // our specific skill removed, but skills/ dir might still exist if it was empty
  const resumeSessionGone = !(await exists(path.join(opencodeRoot, "skills", "resume-session")))
  record("uninstall: removed our resume-session skill only", resumeSessionGone)

  return true
}

async function testUninstallDeletesAgentsWhenOrphaned() {
  // After testUninstallKeepsAgentsWhenReferenced, clear config to mimic "no more references"
  const opencodeRoot = path.join(FAKE_HOME, ".config", "opencode")
  await fs.writeFile(
    path.join(opencodeRoot, "opencode.jsonc"),
    JSON.stringify({ $schema: "https://opencode.ai/config.json" }, null, 2) + "\n"
  )
  // Recreate AGENTS.md so we can test deletion
  await fs.writeFile(path.join(opencodeRoot, "AGENTS.md"), "# leftover\n", "utf8")

  const result = runScript("uninstall.js")
  record("uninstall.js exits 0 (orphan case)", result.status === 0, result.stderr || "")

  const agentsGone = !(await exists(path.join(opencodeRoot, "AGENTS.md")))
  record("uninstall: AGENTS.md removed when no references remain", agentsGone)
}

async function testUninstallPreservesOtherSkills() {
  const opencodeRoot = path.join(FAKE_HOME, ".config", "opencode")
  // Re-run install to set up our skill and AGENTS.md
  let r = runScript("install.js")
  if (r.status !== 0) {
    record("install.js re-setup exits 0", false, r.stderr || r.stdout)
    return
  }
  record("install.js re-setup exits 0", true)

  // Add a sibling skill that we should NOT touch
  const otherSkillDir = path.join(opencodeRoot, "skills", "some-other-skill")
  await fs.mkdir(otherSkillDir, { recursive: true })
  await fs.writeFile(path.join(otherSkillDir, "SKILL.md"), "---\ndescription: other\n---\nOther skill\n", "utf8")

  // Clear references so AGENTS.md gets cleaned up after uninstall
  await fs.writeFile(
    path.join(opencodeRoot, "opencode.jsonc"),
    JSON.stringify({ $schema: "https://opencode.ai/config.json" }, null, 2) + "\n"
  )

  r = runScript("uninstall.js")
  record("uninstall.js exits 0 (preserve sibling skill)", r.status === 0, r.stderr || "")

  const siblingStillThere = await exists(path.join(otherSkillDir, "SKILL.md"))
  record("uninstall: preserves unrelated skill files", siblingStillThere)
  const ourSkillGone = !(await exists(path.join(opencodeRoot, "skills", "resume-session")))
  record("uninstall: removed only our resume-session skill", ourSkillGone)
}

async function testPluginRuntime() {
  const opencodeRoot = path.join(FAKE_HOME, ".config", "opencode")
  // Re-install to set up plugin and history dir
  let r = runScript("install.js")
  if (r.status !== 0) {
    record("install for plugin runtime exits 0", false, r.stderr || r.stdout)
    return
  }

  const projectRoot = path.join(SANDBOX_ROOT, "demo-project")
  await fs.mkdir(projectRoot, { recursive: true })

  const mod = await import(pathToFileURL(path.join(PACKAGE_ROOT, "assets", "plugins", "global-history.mjs")).href)
  const plugin = mod.default
  record("plugin: default export is function", typeof plugin === "function")

  const hooks = await plugin({ project: { root: projectRoot }, directory: opencodeRoot })
  record("plugin: returns event hook", typeof hooks.event === "function")
  record("plugin: returns experimental.session.compacting hook", typeof hooks["experimental.session.compacting"] === "function")

  // Simulate three event types
  await hooks.event({ type: "message.user", content: "hello" })
  await hooks.event({ type: "message.assistant", content: "hi" })
  await hooks["experimental.session.compacting"]({ reason: "context-length" })

  // Allow scheduled async writes to settle
  await new Promise((r) => setTimeout(r, 200))

  // The project key is `${slugify(name)}-${slugify(root)}`; compute it the same way the plugin does
  const projectName = path.basename(projectRoot)
  const slugify = (v) => String(v || "unknown").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "unknown"
  const fullKey = `${slugify(projectName)}-${slugify(projectRoot)}`

  const projectHistoryDir = path.join(opencodeRoot, "history", "projects", fullKey)
  const sessionsIndexPath = path.join(projectHistoryDir, "sessions.json")
  const projectsIndexPath = path.join(opencodeRoot, "history", "projects.json")

  const projectsIndexExists = await exists(projectsIndexPath)
  record("plugin: projects.json written", projectsIndexExists)
  if (projectsIndexExists) {
    const idx = await readJson(projectsIndexPath)
    record("plugin: projects.json contains our project", idx.projects?.some((p) => p.name === projectName), JSON.stringify(idx.projects?.map((p) => p.key)))
  }

  const sessionsIndexExists = await exists(sessionsIndexPath)
  record("plugin: sessions.json written", sessionsIndexExists)
  if (sessionsIndexExists) {
    const idx = await readJson(sessionsIndexPath)
    record("plugin: at least one session recorded", Array.isArray(idx.sessions) && idx.sessions.length > 0)
  }

  // Find the session folder and check raw.json + summary.md
  const sessionsDir = path.join(projectHistoryDir, "sessions")
  const sessionFolders = (await fs.readdir(sessionsDir)).filter((n) => n !== ".DS_Store")
  record("plugin: session folder created", sessionFolders.length > 0, sessionFolders.join(","))
  if (sessionFolders.length > 0) {
    const sf = sessionFolders[0]
    const raw = await readJson(path.join(sessionsDir, sf, "raw.json"))
    const summary = await fs.readFile(path.join(sessionsDir, sf, "summary.md"), "utf8")
    record("plugin: raw.json has events", Array.isArray(raw.events) && raw.events.length > 0, `events=${raw.events?.length}`)
    record("plugin: summary.md has Recent Context", summary.includes("Recent Context"))
  }
}

async function testPluginErrorLogging() {
  // Point the plugin at a path it cannot write to (e.g. a file as a directory)
  const blocker = path.join(FAKE_HOME, ".config", "opencode", "history", "projects")
  await fs.rm(blocker, { recursive: true, force: true })
  await fs.writeFile(path.join(FAKE_HOME, ".config", "opencode", "history", "projects"), "not-a-directory", "utf8")

  const opencodeRoot = path.join(FAKE_HOME, ".config", "opencode")
  const mod = await import(pathToFileURL(path.join(PACKAGE_ROOT, "assets", "plugins", "global-history.mjs")).href)
  const hooks = await mod.default({ project: { root: path.join(SANDBOX_ROOT, "anywhere") }, directory: opencodeRoot })

  // Capture stderr
  const originalWrite = process.stderr.write.bind(process.stderr)
  let captured = ""
  process.stderr.write = (chunk) => { captured += String(chunk); return true }

  try {
    await hooks.event({ type: "message.user", content: "x" })
    await new Promise((r) => setTimeout(r, 100))
  } finally {
    process.stderr.write = originalWrite
  }

  const hasLog = captured.includes("[opencode-global-history]") && captured.includes("persist failed")
  record("plugin: logs persist error to stderr", hasLog, captured.split("\n").slice(0, 3).join(" | "))

  // Restore directory for next test
  await fs.unlink(path.join(FAKE_HOME, ".config", "opencode", "history", "projects"))
}

async function cleanup() {
  await fs.rm(FAKE_HOME, { recursive: true, force: true })
  await fs.rm(SANDBOX_ROOT, { recursive: true, force: true })
}

async function main() {
  process.stdout.write(`Sandbox home: ${FAKE_HOME}\n`)
  process.stdout.write(`Package root: ${PACKAGE_ROOT}\n\n`)

  await testInstall()
  await testUninstallKeepsAgentsWhenReferenced()
  await testUninstallDeletesAgentsWhenOrphaned()
  await testUninstallPreservesOtherSkills()
  await testPluginRuntime()
  await testPluginErrorLogging()

  await cleanup()

  const failed = results.filter((r) => !r.ok)
  process.stdout.write(`\n${results.length - failed.length}/${results.length} passed\n`)
  if (failed.length > 0) {
    process.stdout.write("\nFAILED:\n")
    for (const r of failed) process.stdout.write(`  - ${r.name}\n`)
    process.exit(1)
  }
}

main().catch((err) => {
  process.stderr.write(err && err.stack ? err.stack : String(err))
  process.exit(1)
})
