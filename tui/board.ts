import { inflateSync } from "node:zlib"
import { createImage, drawImage, paint, setCell, text, type Frame, type Image, type Rect } from "tui"
import { files, glyphs, squareAt, squareCoords, type BoardPalette, type Piece, type Position, type Snapshot } from "./model.ts"
import { landingInk, routeAt, unit, type MoveMotion } from "./motion.ts"
import { color, hex, ink, legibleInk, mixInk, type InterfaceInk } from "./palette.ts"

export interface BoardArea {
  x: number
  y: number
  tileWidth: number
  tileHeight: number
}

export interface BoardView {
  state: Snapshot
  position: Position
  live: boolean
  checked: boolean
  last?: { from: string; to: string }
  atlas: PieceAtlas | null
  palette: BoardPalette
  pieceColors: [number, number]
  motion: MoveMotion | null
  selectionTime: number | null
  monochrome: boolean
  interfaceInk?: Pick<InterfaceInk, "paper" | "quiet">
}

const upperHalf = 0x2580
// Bits describe the upper left, upper right, lower left, and lower right.
const quadrants = Array.from(" ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█", (glyph) => glyph.codePointAt(0)!)

export interface PieceAtlas {
  size: number
  tiles: Uint8Array[]
  images: Image[]
  coverage: Map<string, Uint8Array>
  impressions: Map<string, Uint8Array>
}

export function loadAtlas({ size, data }: NonNullable<Snapshot["pieceAtlas"]>): PieceAtlas | null {
  if (!Number.isInteger(size) || size < 1 || size > 256) return null
  const tileBytes = size * size * 4
  const bytes = inflateSync(Buffer.from(data, "base64"), { maxOutputLength: tileBytes * 12 })
  if (bytes.length !== tileBytes * 12) return null
  const tiles = Array.from({ length: 12 }, (_, index) => bytes.subarray(index * tileBytes, (index + 1) * tileBytes))
  return {
    size,
    tiles,
    images: tiles.map((data) => createImage(data, size, size)),
    coverage: new Map(),
    impressions: new Map(),
  }
}

export function boardRect(board: BoardArea): Rect {
  return { x: board.x, y: board.y, columns: board.tileWidth * 8, rows: board.tileHeight * 8 }
}

export function drawBoard(frame: Frame, board: BoardArea, view: BoardView) {
  const { state, position, live, checked, last, atlas, palette, pieceColors, motion, selectionTime, monochrome } = view
  const margin = view.interfaceInk ?? ink
  const { accent } = palette
  const tiles = [palette.light, palette.dark]
  const { x, y, columns, rows } = boardRect(board)
  const { tileWidth, tileHeight } = board
  const native = !!(atlas && !state.portable && !state.glyphs && !monochrome && frame.graphics)
  const raster = !!(atlas && !state.glyphs && !monochrome
    && (state.portable ? tileWidth >= 4 && tileHeight >= 2 : tileWidth >= 8 && tileHeight >= 4))
  const colors: number[] = []
  const targets = new Map(live ? state.targets.map(({ square, capture }) => [square, capture]) : [])
  const active = motion?.cue.routes.filter((route) => motion.time < route.delay + route.duration) ?? []
  const moving = new Set(active.map(({ to }) => to))
  const contact = !motion || motion.time >= motion.cue.contact
  const capture = motion?.cue.capture
  if (motion && !contact && capture && !motion.cue.forward) moving.add(capture.square)
  const checkedKing = checked && contact ? [...position.pieces].find(([, piece]) =>
    piece.kind === "k" && piece.side === position.turn)?.[0] : undefined
  const arrival = contact ? (motion?.cue.routes[0]?.to ?? last?.to) : undefined
  const origin = motion?.cue.routes[0]?.from ?? last?.from
  const focus = state.selected ? squareCoords(state.selected, state.flipped) : null
  const targetInk = (column: number, row: number, paper: number) => {
    const pigment = legibleInk(accent, paper)
    if (selectionTime === null || !focus) return hex(pigment)
    const distance = Math.max(Math.abs(column - focus[0]), Math.abs(row - focus[1]))
    const age = unit((selectionTime - Math.min(52, distance * 9)) / 48)
    return hex(mixInk(paper, pigment, 0.5 + 0.5 * age))
  }

  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const square = squareAt(column, row, state.flipped)
      const tone = (row + column) % 2
      let background = square === checkedKing ? palette.check[tone]
        : live && state.selected === square ? palette.selected[tone]
          : tiles[tone]
      if (motion && contact && (square === arrival || square === capture?.square)) {
        background = mixInk(background, accent, motion.impression * (motion.cue.letterpress ? 0.12 : 0.25))
      }
      if (motion && square === checkedKing) {
        const hold = 1 - unit((motion.time - motion.cue.contact) / 155)
        background = mixInk(background, accent, hold * 0.22)
      }
      colors.push(background)
      const rect = { x: x + column * tileWidth, y: y + row * tileHeight, columns: tileWidth, rows: tileHeight }
      const inverse = monochrome && tone === 1
      paint(frame, rect, { bg: hex(background), inverse })
    }
  }

  const wake = new Map<number, number>()
  const baseAt = (column: number, row: number) =>
    colors[Math.floor((row - y) / tileHeight) * 8 + Math.floor((column - x) / tileWidth)]
  const backgroundAt = (column: number, row: number) =>
    wake.get(row * frame.cells.columns + column) ?? baseAt(column, row)
  const wash = (column: number, row: number, opacity: number, pigment?: number) => {
    if (column < x || column >= x + columns || row < y || row >= y + rows) return
    const base = baseAt(column, row)
    const bg = mixInk(base, pigment === undefined ? accent : legibleInk(pigment, base), opacity)
    if (bg === base && pigment !== undefined) return
    wake.set(row * frame.cells.columns + column, bg)
    paint(frame, { x: column, y: row, columns: 1, rows: 1 }, { bg: hex(bg) })
  }
  if (motion) {
    for (const route of active) {
      const pose = routeAt(route, motion.time, state.flipped)
      if (pose.phase <= 0 || pose.phase >= 1) continue
      if (route.hop) {
        const column = x + Math.round((pose.x + 0.5) * tileWidth) - 1
        const row = y + Math.round((pose.ground + 0.66) * tileHeight) - 1
        wash(column, row, pose.lift * 0.43)
        wash(column + 1, row, pose.lift * 0.43)
      } else {
        for (let lag = 42; lag >= 14; lag -= 14) {
          const behind = routeAt(route, motion.time - lag, state.flipped)
          const column = x + Math.round((behind.x + 0.5) * tileWidth) - 1
          const row = y + Math.round((behind.y + 0.66) * tileHeight) - 1
          wash(column, row, (1 - lag / 52) * Math.sin(pose.phase * Math.PI) * 0.24)
        }
      }
    }
  }
  if (motion?.cue.letterpress) {
    drawLetterpress(board, motion, state.flipped, atlas,
      (column, row, opacity, pigment = accent) => wash(column, row, opacity, pigment))
  }
  for (const [square, captureTarget] of targets) {
    if (position.pieces.has(square)) continue
    const [column, row] = squareCoords(square, state.flipped)
    const cx = x + column * tileWidth + Math.floor((tileWidth - 1) / 2)
    const cy = y + row * tileHeight + Math.floor(tileHeight / 2)
    const background = backgroundAt(cx, cy)
    text(frame, cx, cy, captureTarget ? "×" : "·", {
      fg: targetInk(column, row, background), bg: hex(background),
      bold: true, inverse: monochrome && (column + row) % 2 === 1,
    })
  }

  const draw = (piece: Piece, column: number, row: number) => {
    const rect = {
      x: x + Math.round(column * tileWidth),
      y: y + Math.round(row * tileHeight),
      columns: tileWidth,
      rows: tileHeight,
    }
    const index = pieceIndex(piece)
    if (native && atlas) {
      drawAtlasPiece(frame, rect, atlas, index, backgroundAt)
    } else if (raster && atlas) {
      drawImpression(frame, rect, atlas, index, state.portable ? 1 : 2, backgroundAt)
    } else {
      const cx = rect.x + Math.floor((rect.columns - 1) / 2)
      const cy = rect.y + Math.floor(rect.rows / 2)
      const inverse = monochrome && (Math.floor((cx - x) / tileWidth) + Math.floor((cy - y) / tileHeight)) % 2 === 1
      const background = backgroundAt(cx, cy)
      const fg = hex(legibleInk(pieceColors[piece.side === "w" ? 0 : 1], background))
      text(frame, cx, cy, glyphs[piece.side][piece.kind], { fg, bg: hex(background), inverse }, rect)
    }
  }
  for (const [square, piece] of position.pieces) {
    if (!moving.has(square)) draw(piece, ...squareCoords(square, state.flipped))
  }
  if (motion) {
    if (!contact && capture && motion.cue.forward) {
      draw(capture.piece, ...squareCoords(capture.square, state.flipped))
    }
    for (const route of active) {
      const pose = routeAt(route, motion.time, state.flipped)
      draw(route.piece, pose.x, pose.y)
    }
  }

  const mark = (square: string, kind: "origin" | "arrival" | "cursor" | "capture" | "check") => {
    if (tileWidth < 3) return
    const [c, r] = squareCoords(square, state.flipped)
    const left = x + c * tileWidth
    const top = y + r * tileHeight
    const right = left + tileWidth - 1
    const bottom = top + tileHeight - 1
    const pigment = kind === "cursor" ? color(ink.carbon) : accent
    const markCell = (column: number, row: number, glyph: string) => {
      const background = motion?.cue.letterpress ? backgroundAt(column, row) : colors[r * 8 + c]
      text(frame, column, row, glyph, {
        fg: kind === "capture" ? targetInk(c, r, background) : hex(legibleInk(pigment, background)),
        bg: hex(background),
        inverse: monochrome && (r + c) % 2 === 1,
        bold: kind === "arrival" || kind === "check",
      })
    }
    if (kind === "origin") {
      markCell(left, bottom, "╵")
    } else if (kind === "arrival") {
      markCell(right, bottom, "┘")
    } else {
      markCell(left, top, kind === "capture" ? "[" : "┌")
      markCell(right, bottom, kind === "capture" ? "]" : "┘")
    }
  }
  if (origin) mark(origin, "origin")
  for (const [square, capture] of targets) {
    if (capture && position.pieces.has(square)) mark(square, "capture")
  }
  if (live) mark(state.cursor, "cursor")
  if (arrival) mark(arrival, "arrival")
  if (motion && !motion.cue.letterpress && contact && arrival && motion.impression > 0.08 && tileWidth >= 4 && tileHeight >= 2) {
    const [column, row] = squareCoords(arrival, state.flipped)
    const bg = colors[row * 8 + column]
    const fg = hex(mixInk(bg, legibleInk(accent, bg), motion.impression * 0.8))
    text(frame, x + column * tileWidth, y + row * tileHeight, "┌", { fg, bg: hex(bg) })
  }
  if (checkedKing) mark(checkedKing, "check")

  for (let row = 0; row < rows; row++) {
    const left = tileWidth >= 6 && row === 0 ? "┌" : tileWidth >= 6 && row === rows - 1 ? "└" : "│"
    const right = tileWidth >= 6 && row === 0 ? "┐" : tileWidth >= 6 && row === rows - 1 ? "┘" : "│"
    if (x >= 1) text(frame, x - 1, y + row, left, { fg: hex(palette.frame), bg: margin.paper })
    if (x + columns < frame.rect.columns) text(frame, x + columns, y + row, right, { fg: hex(palette.frame), bg: margin.paper })
  }
  if (state.coordinates) {
    for (let cell = 0; cell < 8; cell++) {
      if (x >= 3) {
        text(frame, x - 3, y + cell * tileHeight + Math.floor(tileHeight / 2),
          String(state.flipped ? cell + 1 : 8 - cell), { fg: margin.quiet, bg: margin.paper })
      }
      text(frame, x + cell * tileWidth + Math.floor((tileWidth - 1) / 2),
        y + rows, files[state.flipped ? 7 - cell : cell], { fg: margin.quiet, bg: margin.paper })
    }
  }
}

function pieceIndex(piece: Piece) {
  return "pnbrqk".indexOf(piece.kind) + (piece.side === "b" ? 6 : 0)
}

function atlasCoverage(atlas: PieceAtlas, index: number, columns: number, rows: number) {
  const key = `${index}:${columns}:${rows}`
  let coverage = atlas.coverage.get(key)
  if (!coverage) {
    coverage = new Uint8Array(columns * rows)
    const pixels = atlas.tiles[index]
    const tileSize = atlas.size
    for (let v = 0; v < tileSize; v++) {
      for (let u = 0; u < tileSize; u++) {
        if (pixels[(v * tileSize + u) * 4 + 3]) {
          coverage[Math.floor(v * rows / tileSize) * columns + Math.floor(u * columns / tileSize)] = 1
        }
      }
    }
    atlas.coverage.set(key, coverage)
  }
  return coverage
}

function drawLetterpress(
  board: BoardArea, motion: MoveMotion, flipped: boolean, atlas: PieceAtlas | null,
  ink: (x: number, y: number, opacity: number, pigment?: number) => void,
) {
  const { x, y, tileWidth, tileHeight } = board
  if (tileWidth < 3) return
  const roomy = tileWidth >= 6 && tileHeight >= 3
  const origin = (square: string) => {
    const [column, row] = squareCoords(square, flipped)
    return [x + column * tileWidth, y + row * tileHeight] as const
  }
  const stamp = (square: string, u: number, v: number, opacity: number, pigment?: number) => {
    const [left, top] = origin(square)
    ink(left + Math.round(u * (tileWidth - 1)), top + Math.round(v * (tileHeight - 1)), opacity, pigment)
  }

  for (const route of motion.cue.routes) {
    const age = motion.time - route.delay
    if (age >= 0 && age < 90) {
      const opacity = 0.25 * (1 - age / 90)
      if (atlas && roomy) {
        const [left, top] = origin(route.from)
        const coverage = atlasCoverage(atlas, pieceIndex(route.piece), tileWidth, tileHeight)
        for (let row = 0; row < tileHeight; row++) {
          for (let column = 0; column < tileWidth; column++) {
            if (coverage[row * tileWidth + column]) ink(left + column, top + row, opacity)
          }
        }
      } else {
        stamp(route.from, 0.4, 0.7, opacity)
        stamp(route.from, 0.6, 0.7, opacity)
      }
    }

    const landing = landingInk(age - route.duration)
    if (!landing) continue
    for (const side of [-1, 1]) {
      const u = 0.5 + side * (0.18 + 0.30 * landing.spread)
      const bottom = 0.68 + 0.30 * landing.spread
      stamp(route.to, u, bottom, landing.opacity)
      if (roomy) {
        const top = 0.62 - 0.6 * landing.spread
        stamp(route.to, u, top, landing.opacity)
        stamp(route.to, u - side * 0.16, top, landing.opacity * 0.68)
        stamp(route.to, u - side * 0.16, bottom, landing.opacity * 0.68)
      }
    }
  }

  const contactAge = motion.time - motion.cue.contact
  const capture = motion.cue.capture
  if (capture && contactAge >= 0 && contactAge < 100 && roomy) {
    const scatter = 0.22 + 0.2 * unit(contactAge / 68)
    const opacity = 0.36 * (1 - contactAge / 100)
    for (const offset of [-scatter, scatter]) {
      stamp(capture.square, 0.5 + offset, 0.38, opacity)
      stamp(capture.square, 0.5 + offset * 0.45, 0.5 + offset, opacity)
    }
  }
  const crown = motion.cue.promotion && landingInk(contactAge - 30)
  if (crown && roomy) {
    const inset = 0.25 - 0.17 * crown.spread
    stamp(motion.cue.move.to, inset, 0.22, crown.opacity, 0xd4a653)
    stamp(motion.cue.move.to, 1 - inset, 0.22, crown.opacity, 0xd4a653)
  }
}

function drawAtlasPiece(
  frame: Frame, rect: Rect, atlas: PieceAtlas, index: number,
  backgroundAt: (x: number, y: number) => number,
) {
  const { columns, rows } = rect
  const coverage = atlasCoverage(atlas, index, columns, rows)
  const { cells } = frame
  const transparent: [number, number, number, number][] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      if (coverage[row * columns + col]) continue
      const at = (rect.y + row) * cells.columns + rect.x + col
      transparent.push([at, cells.chars[at], cells.styles[at], cells.widths[at]])
    }
  }
  const image = atlas.images[index]
  drawImage(frame, rect, image)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      if (coverage[row * columns + col]) {
        const cx = rect.x + col
        const cy = rect.y + row
        cells.styles[cy * cells.columns + cx] = frame.styles.colors(image.id, backgroundAt(cx, cy))
      }
    }
  }
  // The SDK fills the entire placement with placeholders. Preserve the board
  // or another piece where no pixels from this piece land.
  for (const [at, character, style, width] of transparent) {
    cells.chars[at] = character
    cells.styles[at] = style
    cells.widths[at] = width
  }
}

function drawImpression(
  frame: Frame, rect: Rect, atlas: PieceAtlas, index: number, density: 1 | 2,
  backgroundAt: (x: number, y: number) => number,
) {
  const height = rect.rows * 2
  const width = rect.columns * density
  const key = `${index}:${width}:${height}`
  let pixels = atlas.impressions.get(key)
  if (!pixels) {
    pixels = reduceTile(atlas.tiles[index], atlas.size, width, height)
    atlas.impressions.set(key, pixels)
  }
  for (let row = 0; row < rect.rows; row++) {
    for (let column = 0; column < rect.columns; column++) {
      const x = rect.x + column
      const y = rect.y + row
      const stock = backgroundAt(x, y)
      const at = (row * 2 * width + column * density) * 4
      const upper = impressionPixel(pixels, at, stock)
      const lower = impressionPixel(pixels, at + width * 4, stock)
      if (density === 1) {
        if (upper !== stock || lower !== stock) {
          setCell(frame.cells, x, y, upperHalf, frame.styles.colors(upper, lower))
        }
      } else {
        const upperRight = impressionPixel(pixels, at + 4, stock)
        const lowerRight = impressionPixel(pixels, at + (width + 1) * 4, stock)
        if (upper !== stock || lower !== stock || upperRight !== stock || lowerRight !== stock) {
          drawQuadrantCell(frame, x, y, [upper, upperRight, lower, lowerRight])
        }
      }
    }
  }
}

/** A terminal cell has two inks. Fit both to its four spatial samples. */
function drawQuadrantCell(frame: Frame, x: number, y: number, samples: number[]) {
  const reds = samples.map((sample) => sample >> 16)
  const greens = samples.map((sample) => sample >> 8 & 255)
  const blues = samples.map((sample) => sample & 255)
  const totalRed = reds[0] + reds[1] + reds[2] + reds[3]
  const totalGreen = greens[0] + greens[1] + greens[2] + greens[3]
  const totalBlue = blues[0] + blues[1] + blues[2] + blues[3]
  const rgb = (r: number, g: number, b: number, n: number) =>
    (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n)
  let background = rgb(totalRed, totalGreen, totalBlue, 4)
  let foreground = background
  let bestMask = 0
  let bestSeparation = 0
  // Complementary masks are equivalent. Keep the upper-left sample in the background.
  for (let mask = 2; mask < 16; mask += 2) {
    let red = 0
    let green = 0
    let blue = 0
    let count = 0
    for (let i = 1; i < 4; i++) {
      if (!(mask & 1 << i)) continue
      red += reds[i]
      green += greens[i]
      blue += blues[i]
      count++
    }
    const deltaRed = 4 * red - count * totalRed
    const deltaGreen = 4 * green - count * totalGreen
    const deltaBlue = 4 * blue - count * totalBlue
    const separation = (deltaRed ** 2 + deltaGreen ** 2 + deltaBlue ** 2) / (count * (4 - count))
    if (separation <= bestSeparation) continue
    bestSeparation = separation
    bestMask = mask
    foreground = rgb(red, green, blue, count)
    background = rgb(totalRed - red, totalGreen - green, totalBlue - blue, 4 - count)
  }
  setCell(frame.cells, x, y, quadrants[bestMask], frame.styles.colors(foreground, background))
}

/** Average each half-cell's full footprint with alpha weighting before compositing on the square. */
function reduceTile(source: Uint8Array, tileSize: number, width: number, height: number): Uint8Array {
  const pixels = new Uint8Array(width * height * 4)
  const scaleX = tileSize / width
  const scaleY = tileSize / height
  for (let y = 0; y < height; y++) {
    const top = y * scaleY
    const bottom = Math.min(tileSize, (y + 1) * scaleY)
    for (let x = 0; x < width; x++) {
      const left = x * scaleX
      const right = Math.min(tileSize, (x + 1) * scaleX)
      let red = 0
      let green = 0
      let blue = 0
      let alpha = 0
      for (let v = Math.floor(top); v < bottom; v++) {
        const overlapY = Math.min(bottom, v + 1) - Math.max(top, v)
        for (let u = Math.floor(left); u < right; u++) {
          const overlapX = Math.min(right, u + 1) - Math.max(left, u)
          const at = (v * tileSize + u) * 4
          const weight = overlapX * overlapY * source[at + 3]
          red += source[at] * weight
          green += source[at + 1] * weight
          blue += source[at + 2] * weight
          alpha += weight
        }
      }
      if (alpha === 0) continue
      const at = (y * width + x) * 4
      pixels[at] = Math.round(red / alpha)
      pixels[at + 1] = Math.round(green / alpha)
      pixels[at + 2] = Math.round(blue / alpha)
      pixels[at + 3] = Math.round(alpha / (scaleX * scaleY))
    }
  }
  return pixels
}

function impressionPixel(pixels: Uint8Array, at: number, paper: number) {
  const alpha = pixels[at + 3] / 255
  if (!alpha) return paper
  const blend = (ink: number, stock: number) => Math.round(stock + (ink - stock) * alpha)
  return (blend(pixels[at], paper >> 16) << 16)
    | (blend(pixels[at + 1], paper >> 8 & 0xff) << 8)
    | blend(pixels[at + 2], paper & 0xff)
}
