import { paint, text, widthOf, type Frame, type Rect } from "tui"
import type { Appearance, Theme } from "./model.ts"
import { motionStyles, type MotionStyle } from "./motion.ts"
import { hex, interfaceThemes, type InterfaceInk, type InterfaceThemeId } from "./palette.ts"
import type { Hit } from "./view.ts"

export const appearanceParts = ["board", "pieces", "interface", "motion"] as const
export type AppearancePart = (typeof appearanceParts)[number]

export interface ThemePicker {
  part: AppearancePart
  index: number
}

export function drawAppearance(
  frame: Frame, picker: ThemePicker, themes: Theme[], appearance: Appearance, hits: Hit[],
  rail: Rect | undefined, ink: InterfaceInk, interfaceTheme: InterfaceThemeId, motion: MotionStyle,
) {
  const { part } = picker
  const choices: readonly { id: string; name: string; swatches?: readonly `#${string}`[] }[] =
    part === "motion" ? motionStyles
      : part === "interface" ? interfaceThemes.map((theme) => ({
        id: theme.id, name: theme.name, swatches: [theme.ink.paper, theme.ink.red],
      })) : themes.map((theme) => ({
        id: theme.id,
        name: theme.name,
        swatches: (part === "board" ? [theme.board.light, theme.board.dark] : theme.pieceColors).map(hex),
      }))
  const applied = part === "motion" ? motion : part === "interface" ? interfaceTheme : appearance[part]
  const columns = Math.min(rail?.columns ?? frame.rect.columns - 2, 40)
  const rows = Math.min(frame.rect.rows - (rail ? rail.y + 2 : 0), choices.length + 8)
  if (columns < 8 || rows < 6) return
  const x = rail?.x ?? Math.floor((frame.rect.columns - columns) / 2)
  const y = rail ? rail.y + 2 : Math.floor((frame.rect.rows - rows) / 2)
  const panel = { x, y, columns, rows }
  const body = { x: x + 2, y, columns: columns - 4, rows }
  const end = y + rows
  paint(frame, { ...panel, x: x + 1, y: y + 1 }, { bg: ink.edge })
  paint(frame, panel, { bg: ink.cream })
  text(frame, x, y, "━".repeat(columns), { fg: ink.red, bg: ink.cream }, panel)
  text(frame, body.x, y + 1, "Appearance", { fg: ink.carbon, bg: ink.cream, bold: true }, body)
  const appliedName = choices.find(({ id }) => id === applied)?.name ?? ""
  text(frame, body.x, y + 2, appliedName, { fg: ink.quiet, bg: ink.cream }, body)

  const tabLabels = body.columns >= 29 ? ["Board", "Pieces", "Interface", "Motion"]
    : body.columns >= 22 ? ["Board", "Pieces", "UI", "Motion"]
      : body.columns >= 13 ? ["B", "P", "UI", "Motion"]
        : ["B", "P", "UI", "FX"]
  let left = body.x
  for (const [index, tabPart] of appearanceParts.entries()) {
    const active = tabPart === part
    const label = tabLabels[index]
    const tab = { x: left, y: y + 3, columns: widthOf(label), rows: 1 }
    text(frame, left, tab.y, label, { fg: active ? ink.cream : ink.carbon, bg: active ? ink.red : ink.tint }, body)
    if (tab.x + tab.columns <= body.x + body.columns) {
      hits.push({ rect: tab, action: { type: "themePart", part: tabPart } })
    }
    left += tab.columns + 1
  }

  const visible = Math.min(choices.length, Math.max(0, rows - 8))
  const first = Math.max(0, Math.min(picker.index - visible + 1, choices.length - visible))
  for (let index = first; index < first + visible; index++) {
    const theme = choices[index]
    const selected = theme.id === applied
    const focused = index === picker.index
    const row = { ...body, y: y + 5 + index - first, rows: 1 }
    const background = focused ? ink.tint : ink.cream
    paint(frame, row, { bg: background })
    text(frame, row.x, row.y, selected ? "✓" : focused ? "›" : " ", { fg: ink.red, bg: background }, row)
    text(frame, row.x + 2, row.y, theme.name, { fg: ink.carbon, bg: background, bold: selected }, row)
    if (row.columns >= 18 && theme.swatches) {
      for (const [i, shade] of theme.swatches.entries()) {
        text(frame, row.x + row.columns - 5 + i * 2, row.y, "  ", { bg: shade }, row)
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
