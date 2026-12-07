export const files = "abcdefgh"
export type Side = "w" | "b"
export type Kind = "p" | "n" | "b" | "r" | "q" | "k"
export type Direction = "left" | "right" | "up" | "down"
export type Promotion = "queen" | "rook" | "bishop" | "knight"
export type ThemePart = "board" | "pieces"
export type GameSide = "white" | "black"
export type SavedGame = { mode: "local" } | { mode: "maia"; side: GameSide; elo: number }
export type GameChoice = SavedGame | { mode: "configured" }

export type Appearance = Record<ThemePart, string>

export interface BoardPalette {
  light: number
  dark: number
  selected: [number, number]
  check: [number, number]
  accent: number
  frame: number
}

export interface Theme {
  id: string
  name: string
  board: BoardPalette
  pieceColors: [number, number]
}

export type Request =
  | { type: "cursor"; direction: Direction }
  | { type: "square"; square: string }
  | { type: "promote"; piece: Promotion }
  | ({ type: "appearance" } & Partial<Appearance>)
  | { type: "startGame"; game: GameChoice }
  | { type: "activate" | "cancel" | "undo" | "newGame" | "flip" | "coordinates" | "install" | "quit" }

export interface JournalMove {
  san: string
  from: string
  to: string
  fen: string
  check: boolean
  captureSquare: string | null
  rook: [string, string] | null
}

export interface Snapshot {
  revision: number
  initialFen: string
  fen: string
  cursor: string
  selected: string | null
  targets: { square: string; capture: boolean }[]
  flipped: boolean
  coordinates: boolean
  check: boolean
  status: string
  result: "*" | "1-0" | "0-1" | "1/2-1/2"
  message: string
  engineSide: Side | null
  engineName: string | null
  engineTurn: boolean
  engineFailure: string | null
  setup: { phase: "prompt" } | { phase: "installing" | "failed"; detail: string } | null
  promotion: string | null
  glyphs: boolean
  portable: boolean
  animate: boolean
  appearance: Appearance
  themes?: Theme[]
  startedGame?: GameChoice
  startError?: string
  pieceAtlas?: { size: number; data: string }
  journal?: JournalMove[]
}

export interface Piece {
  side: Side
  kind: Kind
}

export interface Position {
  fen: string
  pieces: Map<string, Piece>
  turn: Side
  move: number
}

export const glyphs: Record<Side, Record<Kind, string>> = {
  w: { p: "♙", n: "♘", b: "♗", r: "♖", q: "♕", k: "♔" },
  b: { p: "♟︎", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" },
}
export const names: Record<Kind, string> = {
  p: "Pawn", n: "Knight", b: "Bishop", r: "Rook", q: "Queen", k: "King",
}

export function parsePosition(fen: string): Position {
  const [placement, turn, , , , move] = fen.split(" ")
  const pieces = new Map<string, Piece>()
  for (const [row, rank] of placement.split("/").entries()) {
    let file = 0
    for (const symbol of rank) {
      if (symbol >= "1" && symbol <= "8") {
        file += Number(symbol)
      } else {
        const kind = symbol.toLowerCase() as Kind
        pieces.set(files[file++] + (8 - row), { side: kind === symbol ? "b" : "w", kind })
      }
    }
  }
  return { fen, pieces, turn: turn === "b" ? "b" : "w", move: Number(move) }
}

export function squareAt(column: number, row: number, flipped: boolean): string {
  return flipped ? files[7 - column] + (row + 1) : files[column] + (8 - row)
}

export function squareCoords(square: string, flipped: boolean): [number, number] {
  const file = files.indexOf(square[0])
  const rank = Number(square[1])
  return flipped ? [7 - file, rank - 1] : [file, 8 - rank]
}

const values: Record<Kind, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export function materialBalance(position: Position) {
  let balance = 0
  for (const piece of position.pieces.values()) {
    balance += values[piece.kind] * (piece.side === "w" ? 1 : -1)
  }
  return balance
}

export function pgn(snapshot: Snapshot, journal: JournalMove[]): string {
  const tags = [
    '[Event "Gambit Press"]',
    '[Site "?"]',
    '[Date "????.??.??"]',
    '[Round "?"]',
    `[White "${pgnName(snapshot.engineSide === "w" ? snapshot.engineName : "White")}"]`,
    `[Black "${pgnName(snapshot.engineSide === "b" ? snapshot.engineName : "Black")}"]`,
    `[Result "${snapshot.result}"]`,
  ]
  const turns = journal.flatMap(({ san }, index) => index % 2 === 0 ? [`${index / 2 + 1}.`, san] : [san])
  const lines: string[] = []
  let line = ""
  for (const token of [...turns, snapshot.result]) {
    if (line.length + token.length + 1 > 79) {
      lines.push(line)
      line = ""
    }
    line += (line ? " " : "") + token
  }
  lines.push(line)
  return `${tags.join("\n")}\n\n${lines.join("\n")}\n`
}

function pgnName(name: string | null): string {
  return (name ?? "Engine").replace(/[\x00-\x20\x7f]+/g, " ").replace(/["\\]/g, "\\$&")
}
