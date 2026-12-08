import { paint, text as drawText, widthOf, wrap, type Frame, type Rect, type StyleInput } from "tui"
import { drawAppearance, type AppearancePart, type ThemePicker } from "./appearance.ts"
import { boardRect, drawBoard, type BoardArea, type PieceAtlas } from "./board.ts"
import { drawGameMenu, type GameMenu, type MenuAction } from "./game-menu.ts"
import { headline } from "./headline.ts"
import { glyphs, materialBalance, names, parsePosition, type JournalMove, type Kind, type Position, type Side, type Snapshot, type Theme } from "./model.ts"
import type { MotionStyle, MoveMotion } from "./motion.ts"
import { color, interfaceInk, type InterfaceInk, type InterfaceThemeId } from "./palette.ts"
import type { Preferences } from "./preferences.ts"

function createPainter(frame: Frame, ink: InterfaceInk) {
  const text = (x: number, y: number, value: string, style: StyleInput = {}, clip = frame.rect) =>
    drawText(frame, x, y, value, { fg: ink.carbon, bg: ink.paper, ...style }, clip)
  return { frame, ink, text }
}

type Painter = ReturnType<typeof createPainter>

export type Dialog = "help" | "newGame" | "promotion" | "setup" | "appearance"
export type HitAction = { type: "review"; ply: number } | { type: "dialog"; value: string }
  | { type: "step"; delta: number } | { type: "playback" } | { type: "help" }
  | { type: "menu" } | { type: "gameChoice"; value: MenuAction; index: number }
  | { type: "themes" } | { type: "themePart"; part: AppearancePart } | { type: "themeChoice"; index: number }
export interface Hit {
  rect: Rect
  action: HitAction
}
export interface Surface {
  board?: BoardArea
  rail?: Rect
  hits: Hit[]
}

interface View {
  snapshot: Snapshot | null
  position: Position | null
  journal: JournalMove[]
  replay: number | null
  playing: boolean
  dialog: Dialog | null
  menu: GameMenu | null
  preferences: Preferences
  notice: string
  error: string
  atlas: PieceAtlas | null
  themes: Theme[]
  themePicker: ThemePicker
  interfaceTheme: InterfaceThemeId
  motionStyle: MotionStyle
  motion: MoveMotion | null
  selectionTime: number | null
  monochrome: boolean
}

interface Edition extends View {
  snapshot: Snapshot
  position: Position
  ply: number
  move: JournalMove | undefined
  status: string
}

export function render(frame: Frame, view: View): Surface {
  const ink = interfaceInk(view.interfaceTheme)
  const painter = createPainter(frame, ink)
  const { text } = painter
  const { columns, rows } = frame.rect
  const menu = view.dialog === "appearance" ? null : view.menu
  const surface: Surface = { hits: [] }
  paint(frame, frame.rect, { bg: ink.paper })
  const boardTheme = view.themes.find((theme) => theme.id === view.snapshot?.appearance.board)
  const pieceTheme = view.themes.find((theme) => theme.id === view.snapshot?.appearance.pieces)
  if (!view.snapshot || !view.position || !boardTheme || !pieceTheme) {
    masthead(painter, columns >= 24 ? 3 : 0, 1)
    const status = view.error || "Opening the chess table…"
    const lines = wrap(status, Math.max(1, Math.min(72, columns - 4)))
    const top = Math.max(2, Math.floor((rows - lines.length) / 2))
    for (const [index, line] of lines.entries()) {
      text(Math.max(0, Math.floor((columns - widthOf(line)) / 2)), top + index, line,
        { fg: view.error ? ink.red : ink.quiet })
    }
    text(2, rows - 1, "q  Quit", { fg: ink.quiet })
    return surface
  }

  const live = view.replay === null
  const ply = view.replay ?? view.journal.length
  const move = view.journal[ply - 1]
  const edition = {
    ...view,
    snapshot: view.snapshot,
    position: view.position,
    ply,
    move,
    status: matchStatus(view.snapshot, view.position, live, move, ply === view.journal.length),
  }
  const layout = arrange(frame.rect, view.snapshot.coordinates)
  if (menu && !layout?.rail) {
    drawGameMenu(frame, menu, view.preferences, surface.hits, undefined, ink)
    return surface
  }
  if (layout) {
    const { board, rail } = layout
    surface.board = board
    surface.rail = rail
    drawBoard(frame, board, {
      state: view.snapshot,
      position: view.position,
      last: move,
      live: live && !view.menu,
      checked: live ? view.snapshot.check : (move?.check ?? false),
      atlas: view.atlas,
      palette: boardTheme.board,
      pieceColors: pieceTheme.pieceColors,
      interfaceInk: ink,
      motion: view.motion,
      selectionTime: view.selectionTime,
      monochrome: view.monochrome,
    })
    captions(painter, board, edition, !!rail)
    if (rail && (view.dialog === "appearance" || menu)) {
      masthead(painter, rail.x, rail.y, rail)
      rule(painter, rail.x, rail.y + 1, rail.columns, ink.carbon)
    } else if (rail) broadside(painter, rail, edition, surface.hits)
    else pocket(painter, board, edition, surface.hits)
  } else {
    masthead(painter, 1, 0)
    text(1, Math.max(1, Math.floor(rows / 2)), "Resize to see the board", { fg: ink.quiet })
  }
  if (menu) {
    drawGameMenu(frame, menu, view.preferences, surface.hits, surface.rail, ink)
    return surface
  }
  footer(painter, edition, surface.hits)

  if (view.dialog) {
    surface.hits = []
    if (view.dialog === "appearance") {
      drawAppearance(frame, view.themePicker, view.themes, view.snapshot.appearance, surface.hits,
        surface.rail, ink, view.interfaceTheme, view.motionStyle)
    } else {
      drawDialog(painter, view, surface.hits)
    }
  }
  return surface
}

function arrange({ columns, rows }: Rect, coordinates: boolean): { board: BoardArea; rail?: Rect } | undefined {
  if (rows < 12 || columns < 12) return
  const spread = columns >= 72 && rows >= 19
  const margin = Math.max(2, Math.min(6, Math.floor(columns / 20)))
  const bookMin = columns >= 104 ? 34 : 26
  const availableWidth = spread ? columns - bookMin - margin - 6 : columns - 2 * margin
  const availableHeight = rows - 3 - Number(coordinates)
  const tileHeight = Math.min(8, Math.floor(availableHeight / 8), Math.max(1, Math.floor(availableWidth / 14)))
  if (tileHeight < 1) return
  const tileWidth = Math.min(tileHeight === 2 ? 5 : tileHeight * 2, Math.floor(availableWidth / 8))
  if (tileWidth < 1) return
  const width = tileWidth * 8
  const x = spread ? columns - margin - width : Math.floor((columns - width) / 2)
  const slack = availableHeight - tileHeight * 8
  const y = spread ? 1 + Math.min(4, Math.floor(slack / 2)) : slack >= 1 ? 2 : 1
  return {
    board: { x, y, tileWidth, tileHeight },
    rail: spread ? { x: margin, y: rows >= 29 ? 3 : 1, columns: x - margin - 4, rows } : undefined,
  }
}

function masthead({ frame, text }: Painter, x: number, y: number, clip = frame.rect) {
  text(x, y, clip.columns >= 24 ? "C H E C K M A T T Y" : "CHECKMATTY", { bold: true }, clip)
}

function rule({ ink, text }: Painter, x: number, y: number, width: number, fg = ink.rule) {
  if (width > 0) text(x, y, "─".repeat(width), { fg })
}

function captions(painter: Painter, board: BoardArea, view: Edition, spread: boolean) {
  const { frame, text } = painter
  const { x, y, columns, rows } = boardRect(board)
  const { snapshot, position, replay } = view
  const top = snapshot.flipped ? "w" : "b"
  const bottom = snapshot.flipped ? "b" : "w"
  const advantage = materialBalance(position)
  const taken = capturedPieces(view)
  const coords = Number(snapshot.coordinates)
  const plateBottom = y + rows + coords
  if (spread) {
    player(painter, x - 1, y - 1, columns + 2, top, view, advantage, taken[top])
    player(painter, x - 1, plateBottom, columns + 2, bottom, view, advantage, taken[bottom])
  } else {
    if (y >= 2) player(painter, x - 1, y - 1, columns + 2, top, view, advantage, taken[top])
    if (plateBottom < frame.rect.rows - 2) {
      player(painter, x - 1, plateBottom, columns + 2, bottom, view, advantage, taken[bottom])
    }
    if (frame.rect.columns >= 24) {
      const title = replay === null ? "CHECKMATTY" : "CHECKMATTY  /  REPLAY"
      text(Math.floor((frame.rect.columns - widthOf(title)) / 2), 0, title, { bold: true })
    }
  }
}

function capturedPieces(view: Edition): Record<Side, string> {
  const taken: Record<Side, Kind[]> = { w: [], b: [] }
  const { motion } = view
  const settlingCapture = motion?.cue.capture && motion.time < motion.cue.contact
  const ply = view.ply + (settlingCapture ? (motion.cue.forward ? -1 : 1) : 0)
  for (let turn = 0; turn < ply; turn++) {
    const square = view.journal[turn]?.captureSquare
    if (!square) continue
    const before = parsePosition(view.journal[turn - 1]?.fen ?? view.snapshot.initialFen)
    const victim = before.pieces.get(square)
    if (victim) taken[victim.side === "w" ? "b" : "w"].push(victim.kind)
  }
  const print = (side: Side) => {
    const other = side === "w" ? "b" : "w"
    const order = "qrbnp"
    return taken[side].sort((a, b) => order.indexOf(a) - order.indexOf(b))
      .map((kind) => glyphs[other][kind]).join("")
  }
  return { w: print("w"), b: print("b") }
}

function player(painter: Painter, x: number, y: number, columns: number, side: Side, view: Edition, balance: number, captured: string) {
  const { ink, text } = painter
  const { snapshot, position, replay } = view
  const active = position.turn === side && (replay !== null || snapshot.result === "*")
  const engine = snapshot.engineSide === side ? snapshot.engineName : snapshot.engineSide ? "You" : ""
  const right = x + columns
  const short = columns < 16
  const label = (side === "w" ? "White" : "Black") + (engine && !short ? " · " + engine : "")
  const lead = Math.max(0, balance * (side === "w" ? 1 : -1))
  const score = lead && !short ? "+" + lead : ""
  const scoreX = right - widthOf(score)
  const capturedWidth = columns >= 27 ? Math.min(widthOf(captured), Math.floor(columns / 3)) : 0
  const capturedX = scoreX - capturedWidth - (score && capturedWidth ? 2 : 0)
  const start = x + 2
  const clip = { x, y, columns: Math.max(0, capturedX - x - Number(!!(score || capturedWidth))), rows: 1 }
  text(x, y, active ? "●" : "○", { fg: active ? ink.red : ink.quiet }, clip)
  const end = text(start, y, label, { fg: active ? ink.carbon : ink.quiet, bold: active }, clip)
  if (end + 2 < capturedX) rule(painter, end + 1, y, capturedX - end - 2)
  if (capturedWidth) text(capturedX, y, captured, { fg: ink.quiet }, { x: capturedX, y, columns: capturedWidth, rows: 1 })
  if (score) text(scoreX, y, score, { fg: ink.quiet })
}

function broadside(painter: Painter, rail: Rect, view: Edition, hits: Hit[]) {
  const { frame, ink, text } = painter
  const { x, y, columns } = rail
  const { snapshot, position, replay, journal, move, ply } = view
  const live = replay === null
  masthead(painter, x, y, rail)
  rule(painter, x, y + 1, columns, ink.carbon)

  const number = ply === 0 ? 1 : Math.ceil(ply / 2)
  const mover = ply % 2 ? "White" : "Black"
  const result = live && snapshot.result !== "*"
  const headlineText = result
    ? snapshot.result === "1/2-1/2" ? "½–½" : snapshot.result
    : move?.san ?? "1."
  const kicker = !live ? `REPLAY   ${ply} / ${journal.length}`
    : result ? "FINAL SCORE" : move ? `${number}. ${mover}` : "OPENING POSITION"
  const proof = { x, y: y + 3, columns, rows: 8 }
  const type = { ...proof, x: x + 2, columns: columns - 3 }
  paint(frame, proof, { bg: ink.impression })
  for (let row = 0; row < proof.rows; row++) {
    text(x, proof.y + row, row === 0 ? "╷" : row === proof.rows - 1 ? "╵" : "│",
      { fg: ink.red, bg: ink.impression }, proof)
  }
  const write = (row: number, value: string, style: StyleInput = {}) =>
    text(type.x, y + row, value, { bg: ink.impression, ...style }, type)
  write(3, view.motion && move ? kicker + "   " + move.san : kicker, { fg: live ? ink.quiet : ink.red, bold: !live })
  const printed = !view.monochrome && headline(frame, type.x, y + 4, type.columns,
    headlineText, color(ink.red), color(ink.impression), view.motion?.printing)
  if (!printed) write(5, headlineText, { fg: ink.red, bold: true })
  const detail = move ? moveCaption(view, move) : live ? "" : "Opening position"
  if (detail) write(8, detail, { fg: ink.quiet })
  write(9, view.status, { bold: true, fg: snapshot.check && live ? ink.red : ink.carbon })
  const prompt = feedback(view)
  if (prompt) write(10, prompt, { fg: view.error || snapshot.engineFailure ? ink.red : ink.quiet })

  const scoreY = y + 12
  const tapeY = frame.rect.rows - 4
  if (scoreY + 1 < tapeY) {
    rule(painter, x, scoreY, columns)
    scoreSheet(painter, { ...rail, y: scoreY + 1, rows: tapeY - scoreY - 1 }, view, hits)
  }
  if (tapeY > scoreY && journal.length) {
    timeline(painter, { x, y: tapeY, columns, rows: 1 }, view, hits)
    if (!live) transport(painter, { x, y: tapeY + 1, columns, rows: 1 }, view, hits)
    else if (columns >= 24) {
      text(x, tapeY + 1, "× Capture   + Check", { fg: ink.quiet }, rail)
    }
  }
}

function scoreSheet({ frame, ink, text }: Painter, rect: Rect, view: Edition, hits: Hit[]) {
  const { x, y, columns, rows } = rect
  const { journal, ply, replay } = view
  const whiteX = x + 5
  const blackX = x + Math.max(13, Math.floor(columns / 2) + 1)
  text(whiteX, y, "White", { fg: ink.quiet }, rect)
  text(blackX, y, "Black", { fg: ink.quiet }, rect)
  if (rows <= 1) return
  if (journal.length === 0) {
    text(x, y + 1, "Awaiting first move", { fg: ink.quiet }, rect)
    return
  }
  const visible = rows - 1
  const turns = Math.ceil(journal.length / 2)
  const turn = Math.max(0, Math.ceil(ply / 2) - 1)
  const start = Math.max(0, Math.min(turn - Math.floor(visible / 2), turns - visible))
  const end = Math.min(turns, start + visible)
  for (let index = start; index < end; index++) {
    const lineY = y + 1 + index - start
    const bg = index === turn && ply > 0 ? ink.impression : ink.paper
    if (bg !== ink.paper) paint(frame, { x, y: lineY, columns, rows: 1 }, { bg })
    text(x, lineY, `${index + 1}.`, { fg: ink.quiet, bg }, rect)
    for (const [offset, left, right] of [[0, whiteX, blackX - 1], [1, blackX, x + columns]]) {
      const movePly = index * 2 + offset + 1
      const move = journal[movePly - 1]
      if (!move) continue
      const current = movePly === ply
      const cell = { x: left, y: lineY, columns: right - left, rows: 1 }
      text(left, lineY, move.san,
        { fg: current ? ink.red : ink.carbon, bg, bold: current, underline: current && replay !== null }, cell)
      hits.push({ rect: cell, action: { type: "review", ply: movePly } })
    }
  }
}

function timeline({ ink, text }: Painter, rect: Rect, view: Edition, hits: Hit[]) {
  const { x, y, columns } = rect
  if (columns < 2) return
  const cursor = Math.round(view.ply / view.journal.length * (columns - 1))
  const events = new Map<number, { mark: string; ply: number }>()
  for (const [index, move] of view.journal.entries()) {
    const mark = move.check ? "+" : move.captureSquare ? "×" : ""
    if (!mark) continue
    const column = Math.max(1, Math.round((index + 1) / view.journal.length * (columns - 1)))
    if (events.get(column)?.mark !== "+") events.set(column, { mark, ply: index + 1 })
  }
  for (let i = 0; i < columns; i++) {
    const at = i === cursor
    const event = events.get(i)
    const ply = at ? view.ply : event?.ply ?? Math.round(i / (columns - 1) * view.journal.length)
    const mark = at ? "◆" : event?.mark ?? (i === 0 || i === columns - 1 ? "│" : "·")
    text(x + i, y, mark, { fg: at || event ? ink.red : ink.rule, bold: at }, rect)
    hits.push({ rect: { x: x + i, y, columns: 1, rows: 1 }, action: { type: "review", ply } })
  }
}

function transport({ ink, text }: Painter, rect: Rect, view: Edition, hits: Hit[]) {
  const controls: [string, HitAction][] = [
    ["‹", { type: "step", delta: -1 }],
    [view.playing ? "Space Pause" : "Space Play", { type: "playback" }],
    ["›", { type: "step", delta: 1 }],
    ["Esc Live", { type: "review", ply: view.journal.length + 1 }],
  ]
  let x = rect.x
  for (const [label, action] of controls) {
    const columns = widthOf(label)
    if (x + columns > rect.x + rect.columns) break
    text(x, rect.y, label, { fg: action.type === "playback" ? ink.red : ink.quiet }, rect)
    hits.push({ rect: { x, y: rect.y, columns, rows: 1 }, action })
    x += columns + 2
  }
}

function pocket({ frame, ink, text }: Painter, board: BoardArea, view: Edition, hits: Hit[]) {
  const { x, y, columns, rows } = boardRect(board)
  const after = y + rows + Number(view.snapshot.coordinates)
  const footerY = frame.rect.rows - 1
  const lineY = Math.min(footerY - 1, after + 1)
  if (lineY < after) return
  const rect = { x: Math.max(1, x - 1), y: lineY, columns: Math.min(columns + 2, frame.rect.columns - x), rows: 1 }
  const { move, ply, replay } = view
  const score = move ? `${Math.ceil(ply / 2)}${ply % 2 ? "." : "…"} ${move.san}` : ""
  const label = replay !== null ? "Replay" : score
  const compactFeedback = view.notice || view.error || view.snapshot.engineFailure
    || (replay === null && view.snapshot.selected ? feedback(view) : "")
  const detail = compactFeedback || (replay !== null ? `${score || "Opening position"}  ·  Esc live` : view.status)
  let next = rect.x
  if (label) next = text(next, lineY, label + "  ", { bold: true, fg: ink.red }, rect)
  text(next, lineY, detail, { fg: view.error ? ink.red : ink.carbon }, rect)
  if (label && ply) {
    hits.push({
      rect: { ...rect, columns: next - rect.x },
      action: { type: "review", ply: replay === null ? ply : view.journal.length + 1 },
    })
  }
  if (lineY + 1 < footerY) {
    const extra = feedback(view)
    if (extra !== detail) text(rect.x, lineY + 1, extra, { fg: ink.quiet }, { ...rect, y: lineY + 1 })
  }
}

function moveCaption(view: Edition, move: JournalMove) {
  const before = parsePosition(view.journal[view.ply - 2]?.fen ?? view.snapshot.initialFen)
  const piece = before.pieces.get(move.from)
  const part = move.rook ? "Castling" : piece ? names[piece.kind] : ""
  const taken = move.captureSquare ? before.pieces.get(move.captureSquare) : undefined
  return `${part}${part ? "  " : ""}${move.from} → ${move.to}${taken ? "  × " + names[taken.kind] : ""}`
}

function feedback(view: Edition) {
  const { snapshot, position, ply, replay } = view
  if (view.error || view.notice || snapshot.engineFailure) return view.error || view.notice || snapshot.engineFailure || ""
  if (replay !== null) return ""
  if (snapshot.selected || /cannot|select a|undone|nothing to/i.test(snapshot.message)) return snapshot.message
  if (snapshot.result !== "*") return snapshot.status
  if (/starting/i.test(snapshot.message) || snapshot.engineTurn && snapshot.check) return snapshot.message
  if (snapshot.engineTurn) return ""
  if (ply === 0) return "Enter or click a piece"
  const at = position.pieces.get(snapshot.cursor)
  return at ? `${snapshot.cursor} · ${names[at.kind]}` : snapshot.cursor
}

function matchStatus(snapshot: Snapshot, position: Position, live: boolean, move: JournalMove | undefined, latest: boolean) {
  if (live && snapshot.engineFailure) return "Engine unavailable"
  if (latest) {
    if (snapshot.result === "1-0") return "Checkmate · White wins"
    if (snapshot.result === "0-1") return "Checkmate · Black wins"
    if (snapshot.result === "1/2-1/2") return snapshot.status === "stalemate" ? "Stalemate" : "Draw"
  }
  const side = position.turn === "w" ? "White" : "Black"
  if (live ? snapshot.check : move?.check) return side + " in check"
  return live && snapshot.engineTurn ? side + " is thinking…" : side + " to move"
}

function footer({ frame, ink, text }: Painter, view: Edition, hits: Hit[]) {
  const { rows, columns } = frame.rect
  const x = columns >= 32 ? Math.min(6, Math.floor(columns / 20)) : 1
  const y = rows - 1
  const line = { x, y, columns: columns - x * 2, rows: 1 }
  const help = columns >= 32 ? "?  Help" : "?"
  const helpX = x + line.columns - widthOf(help)
  const shortcuts = view.replay !== null
    ? [["Space", view.playing ? "Pause" : "Play"], ["[ ]", "Step"], ["Esc", "Live"], ["m", "Menu"], ["t", "Themes"], ["y", "FEN"], ["p", "PGN"]]
    : [["↵", "Select"], ["[ ]", "Review"], ["m", "Menu"], ["t", "Themes"], ["u", "Undo"], ["f", "Flip"], ["n", "New game"]]
  let offset = x
  for (const [key, action] of shortcuts) {
    if (offset + widthOf(key + " " + action) >= helpX - 1) break
    const start = offset
    offset = text(offset, y, key, { fg: ink.red, bold: true }, line)
    offset = text(offset, y, " " + action + "   ", { fg: ink.quiet }, line)
    if (key === "Space") {
      hits.push({ rect: { x: start, y, columns: widthOf(key + " " + action), rows: 1 }, action: { type: "playback" } })
    } else if (key === "t") {
      hits.push({ rect: { x: start, y, columns: widthOf(key + " " + action), rows: 1 }, action: { type: "themes" } })
    } else if (key === "m") {
      hits.push({ rect: { x: start, y, columns: widthOf(key + " " + action), rows: 1 }, action: { type: "menu" } })
    }
  }
  text(helpX, y, help, { fg: ink.red, bold: true }, line)
  hits.push({ rect: { x: helpX, y, columns: widthOf(help), rows: 1 }, action: { type: "help" } })
}

function drawDialog({ frame, ink, text }: Painter, view: View, hits: Hit[]) {
  const { dialog, snapshot } = view
  if (!dialog || dialog === "appearance" || !snapshot) return
  const { columns, rows } = frame.rect
  const width = Math.min(52, columns)
  const desiredHeight = dialog === "help" ? 17 : dialog === "promotion" ? 9 : 11
  const height = Math.min(desiredHeight, rows)
  const x = Math.floor((columns - width) / 2)
  const y = Math.floor((rows - height) / 2)
  const rect = { x, y, columns: width, rows: height }
  const body = { x: x + 2, y, columns: Math.max(0, width - 4), rows: height }
  paint(frame, { x: x + 2, y: y + 1, columns: width, rows: height }, { bg: ink.edge })
  paint(frame, rect, { bg: ink.cream })
  text(x, y, "━".repeat(width), { fg: ink.red, bg: ink.cream }, rect)

  const titles = { help: "Controls", newGame: "Start a new game?", promotion: "Promote the pawn", setup: "Set up Maia-3" }
  text(body.x, y + 1, titles[dialog], { fg: ink.carbon, bg: ink.cream, bold: true }, body)
  const caption = (line: number, value: string, fg = ink.carbon) =>
    text(body.x, y + line, value, { fg, bg: ink.cream }, body)
  const button = (left: number, line: number, title: string, value: string, primary = false) => {
    const cells = widthOf(title)
    if (line >= height || left + cells > rect.x + rect.columns) return
    text(left, y + line, title, { fg: primary ? ink.cream : ink.carbon, bg: primary ? ink.red : ink.tint, bold: true }, rect)
    hits.push({ rect: { x: left, y: y + line, columns: cells, rows: 1 }, action: { type: "dialog", value } })
  }

  if (dialog === "help") {
    const actions = [
      ["↑ ↓ ← →  h j k l", "Move the cursor"],
      ["↵  Space  Click", "Select or move a piece"],
      ["[  ]  /  Tab", "Step through moves / review"],
      ["Space in replay", "Play or pause the scoresheet"],
      ["Home  /  End", "First position / live"],
      ["y  /  p", "Copy FEN / copy PGN"],
      ["u  /  n", "Undo / new game"],
      ["f  /  c", "Flip / toggle coordinates"],
      ["t", "Themes and motion"],
      ["m", "Open the main menu"],
      ["Esc  q", "Close / quit"],
    ]
    let line = 3
    for (const [keys, meaning] of actions) {
      if (width >= 43) {
        caption(line, keys, ink.red)
        text(body.x + 18, y + line++, meaning, { fg: ink.carbon, bg: ink.cream }, body)
      } else {
        caption(line++, keys + "  " + meaning, ink.carbon)
      }
    }
    button(body.x, height - 2, " Esc  Close ", "close")
  } else if (dialog === "promotion") {
    caption(3, `Choose the piece for ${snapshot.promotion}.`, ink.quiet)
    const options = [["Q", "Queen"], ["R", "Rook"], ["B", "Bishop"], ["N", "Knight"]]
    for (const [index, [key, name]] of options.entries()) {
      const side = index % 2
      button(body.x + side * (width >= 27 ? 13 : 5), 4 + Math.floor(index / 2),
        width >= 27 ? ` ${key}  ${name.padEnd(6)} ` : ` ${key} `, name.toLowerCase(), index === 0)
    }
    button(body.x, height - 2, " Esc  Cancel ", "close")
  } else if (dialog === "newGame") {
    caption(3, "This clears the current board and journal.", ink.quiet)
    button(body.x, height - 3, " Enter  New game ", "confirm", true)
    button(body.x + 20, height - 3, " Esc  Keep playing ", "close")
  } else if (snapshot.setup) {
    const setup = snapshot.setup
    const detail = setup.phase === "prompt"
      ? "Download Maia-3 and its isolated Python environment to play against the human-like engine."
      : setup.detail
    for (const [index, line] of wrap(detail.replace(/[\x00-\x1f\x7f]/g, " "), Math.max(1, body.columns)).slice(0, Math.max(0, height - 6)).entries()) {
      caption(3 + index, line, setup.phase === "failed" ? ink.red : ink.quiet)
    }
    if (setup.phase === "installing") {
      const pulse = Math.floor(frame.time / 130)
      caption(height - 3, "⠋⠙⠹⠸⠼⠴⠦⠧"[pulse % 8] + "  Installing", ink.red)
      frame.animate()
    } else {
      button(body.x, height - 3, setup.phase === "failed" ? " Enter  Retry " : " Enter  Install ", "install", true)
    }
    button(body.x, height - 2, " Esc  Main menu ", "menu")
  }
}

export function displayedPosition(state: Snapshot | null, journal: JournalMove[], replay: number | null) {
  if (!state) return null
  const fen = replay === null ? state.fen : (journal[replay - 1]?.fen ?? state.initialFen)
  return parsePosition(fen)
}
