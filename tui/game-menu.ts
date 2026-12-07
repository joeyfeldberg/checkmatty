import { paint, text, widthOf, type Frame, type Rect, type StyleInput } from "tui"
import type { GameChoice, SavedGame } from "./model.ts"
import type { InterfaceInk } from "./palette.ts"
import type { Preferences } from "./preferences.ts"
import type { Hit } from "./view.ts"

export type MenuAction = "resume" | "local" | "maia" | "configured" | "startup" | "themes"
  | "side" | "eloDown" | "eloUp" | "play" | "confirm" | "back"

export interface GameMenu {
  page: "main" | "maia" | "confirm"
  focus: number
  maia: Extract<SavedGame, { mode: "maia" }>
  choice?: GameChoice
  canResume: boolean
  configured: boolean
  pending: boolean
  message: string
}

export function gameLabel(game: GameChoice) {
  if (game.mode === "local") return "Local play"
  if (game.mode === "configured") return "Configured engine"
  return "Maia-3"
}

interface MenuRow {
  action: MenuAction
  label: string
  detail?: string
}

export function menuRows(menu: GameMenu, preferences: Preferences): MenuRow[] {
  if (menu.page === "confirm") {
    return [{ action: "back", label: "Keep current game" },
      { action: "confirm", label: menu.choice ? `Start ${gameLabel(menu.choice)}` : "Start new game" }]
  }
  if (menu.page === "maia") {
    return [
      { action: "side", label: `Play as  ${menu.maia.side === "white" ? "White" : "Black"}`, detail: "← →  Switch sides" },
      { action: "eloUp", label: `Rating   −  ${menu.maia.elo}  +`, detail: "← →  Adjust by 100 Elo" },
      { action: "play", label: "Start Maia-3" },
      { action: "back", label: "Back" },
    ]
  }
  const rows: MenuRow[] = []
  if (menu.canResume) rows.push({ action: "resume", label: "Resume game" })
  rows.push(
    { action: "local", label: "Local play", detail: "Two players, one board" },
    { action: "maia", label: "Play Maia-3", detail: "Human-like engine, 600–2600 Elo" },
  )
  if (menu.configured) rows.push({ action: "configured", label: "Configured engine", detail: "Use your command-line opponent" })
  rows.push({
    action: "startup", label: preferences.startup === "menu" ? "Launch to main menu" : "Launch last mode",
    detail: preferences.lastGame ? `Last played · ${gameLabel(preferences.lastGame)}` : "Choose what opens at launch",
  })
  rows.push({ action: "themes", label: "Appearance", detail: "Board, pieces, and interface" })
  return rows
}

export function drawGameMenu(
  frame: Frame, menu: GameMenu, preferences: Preferences, hits: Hit[], rail: Rect | undefined, ink: InterfaceInk,
) {
  const { columns, rows } = frame.rect
  const width = rail ? Math.min(46, rail.columns) : Math.min(46, Math.max(0, columns - 4))
  const items = menuRows(menu, preferences)
  const title = menu.page === "maia" ? "Play Maia-3" : menu.page === "confirm" ? "Replace current game?" : "Choose a game"
  const expanded = rows >= 8 + items.length * 3
  const step = expanded ? 3 : 1
  const x = rail?.x ?? Math.floor((columns - width) / 2)
  const y = rail ? rail.y + 2 : Math.max(0, Math.floor((rows - (7 + items.length * step)) / 2))
  const clip = { x, y, columns: width, rows: rows - y }
  const draw = (offset: number, line: number, value: string, fg: StyleInput["fg"] = ink.carbon, bg: StyleInput["bg"] = ink.paper, bold = false) =>
    text(frame, x + offset, y + line, value, { fg, bg, bold }, clip)
  if (!rail) draw(0, 0, "C H E C K M A T T Y", ink.carbon, ink.paper, true)
  draw(0, 1, title, ink.carbon, ink.paper, true)
  draw(0, 2, "─".repeat(width), ink.rule)
  const offset = expanded ? 4 : 3

  for (const [index, item] of items.entries()) {
    const line = offset + index * step
    if (y + line >= rows - 1) break
    const focused = index === menu.focus
    const fg = focused ? ink.cream : ink.carbon
    const bg = focused ? ink.red : ink.paper
    const area = { x, y: y + line, columns: width, rows: 1 }
    paint(frame, area, { bg })
    draw(0, line, focused ? "› " : "  ", fg, bg, true)
    draw(2, line, item.label, fg, bg, true)
    if (expanded && item.detail) draw(2, line + 1, item.detail, ink.quiet)
    if (!menu.pending) {
      if (menu.page === "maia" && item.action === "eloUp" && width >= widthOf(item.label) + 2) {
        const { label } = item
        const minusX = x + 2 + label.indexOf("−")
        hits.push({ rect: { ...area, columns: minusX - x + 1 }, action: { type: "gameChoice", value: "eloDown", index } })
        hits.push({ rect: { ...area, x: minusX + 1, columns: x + width - minusX - 1 }, action: { type: "gameChoice", value: "eloUp", index } })
      } else {
        hits.push({ rect: area, action: { type: "gameChoice", value: item.action, index } })
      }
    }
  }
  if (menu.pending || menu.message) {
    const message = menu.pending ? "Opening the game…" : menu.message.replace(/[\x00-\x1f\x7f]/g, " ")
    draw(0, Math.min(rows - y - 2, offset + items.length * step), message, ink.red)
  }
  draw(0, rows - y - 1, width >= 30 ? "↑ ↓  Choose    ↵  Open    q  Quit" : "↑ ↓   ↵   q Quit", ink.quiet)
}
