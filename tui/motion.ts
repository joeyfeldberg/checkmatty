import { parsePosition, squareCoords, type JournalMove, type Piece } from "./model.ts"

export const motionStyles = [
  { id: "standard", name: "Standard" },
  { id: "letterpress", name: "Letterpress" },
  { id: "off", name: "Off" },
] as const

export type MotionStyle = (typeof motionStyles)[number]["id"]

interface Route {
  piece: Piece
  from: string
  to: string
  delay: number
  duration: number
  hop: boolean
}

interface Capture {
  piece: Piece
  square: string
}

export interface MoveCue {
  routes: Route[]
  capture?: Capture
  forward: boolean
  contact: number
  duration: number
  move: JournalMove
  letterpress: boolean
  promotion: boolean
}

export interface MoveMotion {
  cue: MoveCue
  time: number
  impression: number
  printing: number
}

export function moveCue(
  move: JournalMove, beforeFen: string, forward: boolean, style: MotionStyle = "standard",
): MoveCue | null {
  if (style === "off") return null
  const before = parsePosition(beforeFen)
  const source = forward ? before : parsePosition(move.fen)
  const piece = source.pieces.get(forward ? move.from : move.to)
  if (!piece) return null

  const route = (from: string, to: string, actor: Piece, delay = 0): Route => {
    const [fx, fy] = squareCoords(from, false)
    const [tx, ty] = squareCoords(to, false)
    const distance = Math.max(Math.abs(fx - tx), Math.abs(fy - ty))
    return {
      piece: actor,
      from: forward ? from : to,
      to: forward ? to : from,
      delay,
      duration: 86 + Math.min(62, distance * 12),
      hop: piece.kind === "n" && actor.kind === "n",
    }
  }

  const routes = [route(move.from, move.to, piece, !forward && move.rook ? 26 : 0)]
  if (move.rook) {
    const rook = source.pieces.get(move.rook[forward ? 0 : 1])
    if (rook) routes.push(route(move.rook[0], move.rook[1], rook, forward ? 30 : 0))
  }
  const victim = move.captureSquare ? before.pieces.get(move.captureSquare) : undefined
  const capture = victim && move.captureSquare ? { square: move.captureSquare, piece: victim } : undefined
  const contact = Math.max(...routes.map((actor) => actor.delay + actor.duration))
  const letterpress = style === "letterpress" && forward
  const promotion = letterpress && piece.kind === "p" && /[18]$/.test(move.to)
  const settle = move.check ? 155 : promotion ? 150 : letterpress ? 120 : 110
  return { routes, capture, contact, duration: contact + settle, forward, move, letterpress, promotion }
}

export function landingInk(age: number) {
  if (age < 0 || age >= 120) return null
  const spread = unit(age / 65)
  const opacity = 0.42 * unit(age / 22) * (1 - unit((age - 65) / 55))
  return { spread, opacity }
}

export function motionAt(cue: MoveCue, time: number): MoveMotion | null {
  if (time >= cue.duration) return null
  return {
    cue,
    time,
    impression: 1 - unit((time - cue.contact) / 110),
    printing: unit((time - cue.contact + 22) / 100),
  }
}

export function routeAt(route: Route, time: number, flipped: boolean) {
  const [fromX, fromY] = squareCoords(route.from, flipped)
  const [toX, toY] = squareCoords(route.to, flipped)
  const phase = unit((time - route.delay) / route.duration)
  // Pieces gather speed quickly and settle without moving past the square.
  const travel = phase * phase * (3 - 2 * phase)
  const x = fromX + (toX - fromX) * travel
  const ground = fromY + (toY - fromY) * travel
  const lift = route.hop ? Math.sin(phase * Math.PI) * 0.38 : 0
  return { x, y: Math.max(0, ground - lift), ground, lift, phase }
}

export function unit(value: number) {
  return Math.max(0, Math.min(1, value))
}
