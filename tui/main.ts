import { spawn, spawnSync } from "node:child_process"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { colorDepthOf, runApp } from "tui"
import { createChessApp } from "./app.ts"
import { probeOrcaGraphics } from "./graphics.ts"
import type { Snapshot } from "./model.ts"
import { preferencesPath, readPreferences, writePreferences } from "./preferences.ts"

const args = process.argv.slice(2)
const backend = process.env.CHECKMATTY_BACKEND
const command = backend ?? "cargo"
const commandArgs = backend ? [] : ["run", "--quiet", "--bin", "chess-tui", "--"]
const cwd = backend ? undefined : fileURLToPath(new URL("..", import.meta.url))
const colorDepth = colorDepthOf(process.env)
const graphicsArgument = args.findIndex((arg) => arg === "--graphics" || arg.startsWith("--graphics="))
const graphics = graphicsArgument < 0 ? "auto"
  : args[graphicsArgument].split("=")[1] ?? args[graphicsArgument + 1]
if (args.some((arg) => ["-h", "--help", "-V", "--version"].includes(arg))) {
  const result = spawnSync(command, [...commandArgs, ...args], { cwd, stdio: "inherit" })
  if (result.error) console.error(result.error.message)
  process.exitCode = result.status ?? 1
} else if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error("Checkmatty needs an interactive terminal.")
  process.exitCode = 1
} else {
  const direct = colorDepth !== "none" && !process.env.TMUX && !process.env.TERM?.startsWith("screen")
  const wantsImages = graphics === "auto" || graphics === "kitty"
  const sdkImages = direct && (process.env.TERM === "xterm-kitty" || process.env.TERM === "xterm-ghostty")
  const orca = process.env.TERM_PROGRAM?.toLowerCase() === "orca" || !!process.env.ORCA_TERMINAL_HANDLE
  const orcaImages = wantsImages && direct && orca && !sdkImages
    && await probeOrcaGraphics(process.stdin, process.stdout)
  if (graphics === "kitty" && !sdkImages && !orcaImages) {
    console.error("Kitty graphics need a compatible terminal with inline images enabled. Try --graphics auto for the portable board.")
    process.exitCode = 1
  } else {
    await run(sdkImages || orcaImages, orcaImages)
  }
}

async function run(nativeGraphics: boolean, orcaImages: boolean) {
  const path = preferencesPath()
  const preferences = readPreferences(path)
  const engineArgument = args.findIndex((arg) => arg === "--engine" || arg.startsWith("--engine="))
  const engine = engineArgument < 0 ? undefined : args[engineArgument].split("=")[1] ?? args[engineArgument + 1]
  const lastGame = engineArgument < 0 && preferences.startup === "last" ? preferences.lastGame : undefined
  const child = spawn(command, [...commandArgs, "--stdio", ...args], { cwd, stdio: "pipe" })
  let stderr = ""
  let closing = false
  let processError = ""
  const colors = nativeGraphics ? "truecolor" : colorDepth
  const controller = createChessApp(
    (request) => {
      if (child.stdin.writable) child.stdin.write(JSON.stringify(request) + "\n")
    },
    () => app.stop(),
    colors === "none",
    orcaImages,
    {
      preferences,
      showMenu: engineArgument < 0 && !lastGame,
      autoStart: lastGame?.mode === "maia" ? lastGame : undefined,
      configuredEngine: !!engine && engine.toLowerCase() !== "maia",
      save: (next) => writePreferences(path, next),
    },
  )
  const app = runApp({ ...controller.options, colors })

  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  lines.on("line", (line) => {
    if (closing) return
    try {
      controller.update(JSON.parse(line) as Snapshot)
    } catch {
      controller.fail("The chess session returned an invalid response. Press q to quit.")
      child.stdin.end()
    }
    app.redraw()
  })
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-8192)
  })
  child.stdin.on("error", () => {
    // The close event reports the status once stderr is fully drained.
  })
  child.on("error", (error) => {
    processError = error.message
  })
  const closed = new Promise<void>((resolve) => {
    child.on("close", (code) => {
      if (!closing) {
        const detail = (processError || stderr || `Chess session exited (${code ?? "interrupted"})`)
          // Strip ANSI escapes and control characters before displaying subprocess output.
          .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
          .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, " ")
          .trim()
        controller.fail(detail)
        app.redraw()
      }
      resolve()
    })
  })

  try {
    process.exitCode = await app.done()
  } finally {
    closing = true
    lines.close()
    child.stdin.end()
    // Give the session time to exit on EOF before terminating the child.
    const timeout = setTimeout(() => child.kill(), 2500)
    await closed
    clearTimeout(timeout)
  }
}
