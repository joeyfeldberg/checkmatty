import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import type { SavedGame } from "./model.ts"
import { motionStyles, type MotionStyle } from "./motion.ts"
import { interfaceThemes, type InterfaceThemeId } from "./palette.ts"

export interface Preferences {
  startup: "menu" | "last"
  lastGame?: SavedGame
  interfaceTheme?: InterfaceThemeId
  motion?: MotionStyle
}

// Keep the existing file so the app rename preserves startup preferences.
const filename = "gambit-press.json"

export function preferencesPath() {
  if (process.env.CHESS_TUI_DATA_DIR) return join(process.env.CHESS_TUI_DATA_DIR, filename)
  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Application Support", "chess-tui", filename)
  }
  const root = process.platform === "win32"
    ? process.env.APPDATA ?? homedir()
    : process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config")
  return join(root, "chess-tui", filename)
}

export function readPreferences(path: string): Preferences {
  try {
    const value = JSON.parse(readFileSync(path, "utf8")) as Partial<Preferences> | null
    const game = value?.lastGame
    const lastGame = game?.mode === "local"
      || game?.mode === "maia" && (game.side === "white" || game.side === "black")
        && Number.isInteger(game.elo) && game.elo >= 600 && game.elo <= 2600
      ? game : undefined
    const interfaceTheme = interfaceThemes.find((theme) => theme.id === value?.interfaceTheme)?.id
    const motion = motionStyles.find((style) => style.id === value?.motion)?.id
    return {
      startup: value?.startup === "last" ? "last" : "menu",
      lastGame,
      ...(interfaceTheme && { interfaceTheme }),
      ...(motion && { motion }),
    }
  } catch {
    return { startup: "menu" }
  }
}

export function writePreferences(path: string, preferences: Preferences) {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  try {
    writeFileSync(temporary, JSON.stringify(preferences, null, 2) + "\n", { mode: 0o600 })
    renameSync(temporary, path)
  } finally {
    rmSync(temporary, { force: true })
  }
}
