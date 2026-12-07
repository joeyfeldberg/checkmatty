import { paint, text, widthOf, type Frame, type Rect } from "tui"
import type { Appearance, Theme, ThemePart } from "./model.ts"
import { hex, ink } from "./palette.ts"
import type { Hit } from "./view.ts"

export interface ThemePicker {
  part: ThemePart
  index: number
}

export function drawAppearance(
  frame: Frame, picker: ThemePicker, themes: Theme[], appearance: Appearance, hits: Hit[], rail?: Rect,
) {
  const columns = Math.min(rail?.columns ?? frame.rect.columns - 2, 40)
  const rows = Math.min(frame.rect.rows, themes.length + 8)
  if (columns < 8 || rows < 6) return
  const x = rail?.x ?? Math.floor((frame.rect.columns - columns) / 2)
  const y = rail ? rail.y + 2 : Math.floor((frame.rect.rows - rows) / 2)
  const panel = { x, y, columns, rows }
  const body = { x: x + 2, y, columns: columns - 4, rows }
  const end = y + rows
  paint(frame, { ...panel, x: x + 1, y: y + 1 }, { bg: ink.edge })
  paint(frame, panel, { bg: ink.cream })
  text(frame, x, y, "━".repeat(columns), { fg: ink.red, bg: ink.cream }, panel)
  text(frame, body.x, y + 1, "Themes", { fg: ink.carbon, bg: ink.cream, bold: true }, body)
  const boardName = themes.find(({ id }) => id === appearance.board)?.name
  const pieceName = themes.find(({ id }) => id === appearance.pieces)?.name
  text(frame, body.x, y + 2, `${boardName} / ${pieceName}`, { fg: ink.quiet, bg: ink.cream }, body)

  let left = body.x
  for (const part of ["board", "pieces"] as const) {
    const active = part === picker.part
    const label = part === "board" ? " Board " : " Pieces "
    const tab = { x: left, y: y + 3, columns: widthOf(label), rows: 1 }
    text(frame, left, tab.y, label, { fg: active ? ink.cream : ink.carbon, bg: active ? ink.red : ink.tint }, body)
    hits.push({ rect: tab, action: { type: "themePart", part } })
    left += tab.columns + 1
  }

  const visible = Math.min(themes.length, Math.max(0, rows - 8))
  const first = Math.max(0, Math.min(picker.index - visible + 1, themes.length - visible))
  for (let index = first; index < first + visible; index++) {
    const theme = themes[index]
    const selected = theme.id === appearance[picker.part]
    const focused = index === picker.index
    const row = { ...body, y: y + 5 + index - first, rows: 1 }
    const background = focused ? ink.tint : ink.cream
    paint(frame, row, { bg: background })
    text(frame, row.x, row.y, selected ? "✓" : focused ? "›" : " ", { fg: ink.red, bg: background }, row)
    text(frame, row.x + 2, row.y, theme.name, { fg: ink.carbon, bg: background, bold: selected }, row)
    if (row.columns >= 18) {
      const shades = picker.part === "board" ? [theme.board.light, theme.board.dark] : theme.pieceColors
      for (const [i, shade] of shades.entries()) {
        text(frame, row.x + row.columns - 5 + i * 2, row.y, "  ", { bg: hex(shade) }, row)
      }
    }
    hits.push({ rect: row, action: { type: "themeChoice", index } })
  }

  const shortcuts = { ...body, y: end - 2, rows: 1 }
  text(frame, body.x, shortcuts.y, "Tab  Switch   ↑↓  Browse", { fg: ink.quiet, bg: ink.cream }, shortcuts)
  const confirm = { ...body, y: end - 1, rows: 1 }
  text(frame, body.x, confirm.y, "↵  Apply   Esc  Close", { fg: ink.red, bg: ink.cream }, confirm)
  if (confirm.columns >= 8) {
    hits.push({ rect: { ...confirm, columns: 8 }, action: { type: "themeChoice", index: picker.index } })
  }
  if (confirm.columns >= 20) {
    hits.push({
      rect: { x: body.x + 11, y: confirm.y, rows: 1, columns: 10 },
      action: { type: "dialog", value: "close" },
    })
  }
}
