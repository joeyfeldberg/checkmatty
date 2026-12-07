import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"
import { createTestApp } from "tui"
import { createChessApp } from "./app.ts"
import type { Request, Snapshot } from "./model.ts"

const moves: Request[] = [
  { type: "activate" },
  { type: "square", square: "e4" },
  { type: "square", square: "e7" },
  { type: "square", square: "e5" },
  { type: "square", square: "g1" },
  { type: "square", square: "f3" },
  { type: "flip" },
  { type: "undo" },
  ...("g1 f3 b8 c6 f1 b5 a7 a6 b5 a4 g8 f6 e1 g1".split(" ").map(
    (square): Request => ({ type: "square", square }),
  )),
  { type: "newGame" },
  ...("e2 e4 a7 a6 e4 e5 d7 d5 e5 d6".split(" ").map(
    (square): Request => ({ type: "square", square }),
  )),
  { type: "quit" },
]

function session(requests: Request[], flags: string[] = []): Snapshot[] {
  const result = spawnSync("cargo", ["run", "--quiet", "--bin", "chess-tui", "--", "--stdio", ...flags], {
    input: requests.map((request) => JSON.stringify(request)).join("\n") + "\n",
    encoding: "utf8",
    timeout: 120_000,
  })
  assert.equal(result.status, 0, result.error?.message ?? result.stderr)
  return result.stdout.trim().split("\n").map((line) => JSON.parse(line) as Snapshot)
}

const states = session(moves)
const [initial, selected, e4, , e5, , nf3, flipped, undone] = states

function open(snapshot: Snapshot, columns = 80, rows = 24, graphics = false) {
  const requests: Request[] = []
  let stopped = false
  const controller = createChessApp((request) => requests.push(request), () => { stopped = true })
  controller.update({ ...snapshot, themes: initial.themes, pieceAtlas: initial.pieceAtlas })
  const app = createTestApp({ ...controller.options, columns, rows, graphics })
  return { app, controller, requests, stopped: () => stopped }
}

test("Rust publishes correct legal targets, replay positions and undo", () => {
  assert.equal(selected.selected, "e2")
  assert.deepEqual(selected.targets, [{ square: "e3", capture: false }, { square: "e4", capture: false }])
  assert.equal(selected.journal, undefined)
  assert.deepEqual(nf3.journal?.map(({ san }) => san), ["e4", "e5", "Nf3"])
  assert.equal(nf3.journal?.[0].fen, e4.fen)
  assert.ok(flipped.flipped)
  assert.equal(undone.fen, e5.fen)
  assert.equal(undone.journal?.length, 2)
  const castle = states.find((state) => state.journal?.at(-1)?.san === "O-O")
  assert.deepEqual(castle?.journal?.at(-1)?.rook, ["h1", "f1"])
  assert.equal(states.at(-1)?.journal?.at(-1)?.captureSquare, "d5")
})

test("the SDK animates piece travel and respects immediate moves", () => {
  const animated = open(initial)
  const immediate = open({ ...initial, animate: false })
  animated.controller.update(e4)
  immediate.controller.update({ ...e4, animate: false })
  animated.app.resize(80, 24)
  immediate.app.resize(80, 24)
  assert.notDeepEqual(animated.app.screen(), immediate.app.screen())
  animated.app.advance(360)
  assert.deepEqual(animated.app.screen(), immediate.app.screen())
})

test("en passant lands its impression at contact and reverses the capture during review", () => {
  const after = states.at(-1)!
  const before = states.findLast((state) => state.journal?.at(-1)?.san === "d5")!
  const { app, controller, requests } = open(before)
  // The fixture remains flipped from the earlier game, so d5 is in column 4.
  const d5 = { x: 58, y: 12 }
  const d6 = { x: 58, y: 14 }
  controller.update(after)
  app.resize(80, 24)
  assert.equal(app.cell(d5.x, d5.y).text, "♟︎")
  app.advance(150)
  assert.equal(app.cell(d5.x, d5.y).text, " ")
  assert.equal(app.cell(d6.x, d6.y).text, "♙")
  const pressure = app.cell(d6.x, d6.y).bg
  app.advance(140)
  assert.notEqual(app.cell(d6.x, d6.y).bg, pressure)
  app.press("[")
  assert.equal(app.cell(d5.x, d5.y).text, " ")
  app.advance(300)
  assert.equal(app.cell(d5.x, d5.y).text, "♟︎")
  assert.deepEqual(requests, [])
})

test("the score can play without effects, pauses at its end, and stops on a seek", () => {
  const { app, requests } = open({ ...nf3, animate: false })
  app.press("home")
  const play = app.find("Space Play")
  assert.ok(play)
  app.click(play.x, play.y)
  assert.ok(app.find("Space Pause"))
  app.advance(660)
  assert.ok(app.find("REPLAY   1 / 3"))
  app.advance(660)
  assert.ok(app.find("REPLAY   2 / 3"))
  app.advance(660)
  assert.ok(app.find("REPLAY   3 / 3"))
  assert.equal(app.find("Space Pause"), null)
  app.press("space")
  assert.ok(app.find("REPLAY   0 / 3"))
  const e5 = app.find("e5")
  assert.ok(e5)
  app.click(e5.x, e5.y)
  assert.ok(app.find("REPLAY   2 / 3"))
  assert.equal(app.find("Space Pause"), null)
  app.advance(2000)
  assert.ok(app.find("REPLAY   2 / 3"))
  app.press("escape")
  assert.equal(app.find("REPLAY"), null)
  assert.deepEqual(requests, [])
})

test("replay steps and clicks through the journal without sending board commands", () => {
  const { app, requests } = open(nf3)
  const first = app.find("e4")
  assert.ok(first)
  app.click(first.x, first.y)
  assert.ok(app.find("REPLAY"))
  assert.ok(app.find("Pawn  e2 → e4"))
  app.press("y")
  assert.deepEqual(app.copied(), [e4.fen])
  app.press("right")
  assert.ok(app.find("Pawn  e7 → e5"))
  app.press("u")
  assert.deepEqual(requests, [])
  app.press("end")
  assert.ok(app.find("Knight  g1 → f3"))
  assert.equal(app.find("REPLAY"), null)
  app.press("p")
  assert.match(app.copied().at(-1)!, /1\. e4 e5 2\. Nf3 \*/)
})

test("compact and flipped layouts preserve displayed orientation and mouse coordinates", () => {
  const { app, controller, requests } = open(initial)
  app.click(37, 4)
  assert.deepEqual(requests.pop(), { type: "square", square: "a8" })
  controller.update(flipped)
  app.resize(80, 24)
  app.click(37, 4)
  assert.deepEqual(requests.pop(), { type: "square", square: "h1" })
  app.resize(42, 20)
  assert.ok(app.find("GAMBIT PRESS"))
  assert.equal(app.find("Resize to see the board"), null)
  assert.ok(app.find("Black"))
  app.press("?")
  assert.ok(app.find("Controls"))
  app.press("escape")
  app.press("q")
})

test("native pieces reuse the atlas and retain the paper behind placeholders", () => {
  const { app } = open(initial, 80, 24, true)
  assert.match(app.graphics(), /a=t,f=32,s=192,v=192/)
  assert.equal(app.cell(37, 3).bg, "#e4d7b9")
  assert.equal(app.cell(42, 3).bg, "#ad9778")
  app.press("?")
  assert.ok(app.find("Controls"))
  app.press("escape")
  assert.equal(app.graphics(), "")
})

test("portable pieces use continuous shaded silhouettes when the board has enough resolution", () => {
  const { app } = open(initial, 190, 70)
  const board = app.screen().join("\n")
  assert.match(board, /[▘▝▖▌▞▛▗▚▐▜▙▟]/)
  assert.doesNotMatch(board, /[\u2800-\u28ff]/)
  assert.equal(app.graphics(), "")

  app.resize(116, 34)
  assert.ok(app.find("♚"))
  assert.ok(app.find("♔"))
})

test("board and piece themes can be mixed with independent settings and controls", () => {
  const [starting, board, pieces] = session([
    { type: "appearance", board: "nocturne" },
    { type: "appearance", pieces: "blueprint" },
    { type: "quit" },
  ])
  const [cli] = session([{ type: "quit" }], ["--board-theme", "kiln", "--piece-theme", "alpine"])
  assert.deepEqual(starting.themes?.map(({ id }) => id), [
    "art-deco", "nocturne", "kiln", "afterimage", "alpine", "blueprint",
  ])
  assert.deepEqual(board.appearance, { board: "nocturne", pieces: "art-deco" })
  assert.equal(board.pieceAtlas, undefined)
  assert.deepEqual(pieces.appearance, { board: "nocturne", pieces: "blueprint" })
  assert.ok(pieces.pieceAtlas)
  assert.notEqual(pieces.pieceAtlas.data, starting.pieceAtlas?.data)
  assert.equal(pieces.fen, starting.fen)
  assert.equal(pieces.revision, starting.revision)
  assert.deepEqual(cli.appearance, { board: "kiln", pieces: "alpine" })

  const { app, controller, requests } = open(starting, 80, 24, true)
  const menu = app.find("t Themes")
  assert.ok(menu)
  app.click(menu.x, menu.y)
  app.press("down")
  app.press("enter")
  assert.deepEqual(requests.pop(), { type: "appearance", board: "nocturne" })
  controller.update(board)
  app.resize(80, 24)
  assert.equal(app.cell(37, 3).bg, "#4e607b")
  app.graphics()
  app.press("tab")
  const blueprint = app.find("Blueprint")
  assert.ok(blueprint)
  app.click(blueprint.x, blueprint.y)
  assert.deepEqual(requests.pop(), { type: "appearance", pieces: "blueprint" })
  controller.update(pieces)
  app.resize(80, 24)
  assert.equal(app.cell(37, 3).bg, "#4e607b")
  assert.match(app.graphics(), /a=t,f=32,s=192,v=192/)
  app.press("escape")
  assert.equal(app.find("Blueprint"), null)
  assert.ok(app.find("White to move"))
})

test("promotion buttons and the new game confirmation keep input off the board", () => {
  const { app, controller, requests } = open(nf3)
  app.press("n")
  assert.ok(app.find("Start a new game?"))
  app.press("escape")
  assert.deepEqual(requests, [])
  app.press("n")
  app.press("enter")
  assert.deepEqual(requests.pop(), { type: "newGame" })
  controller.update({ ...nf3, promotion: "a8", journal: undefined })
  app.resize(80, 24)
  assert.ok(app.find("Promote the pawn"))
  const knight = app.find("N  Knight")
  assert.ok(knight)
  app.click(knight.x, knight.y)
  assert.deepEqual(requests.pop(), { type: "promote", piece: "knight" })
  app.press("q")
  assert.deepEqual(requests.pop(), { type: "promote", piece: "queen" })
})

test("managed engine installation waits for an explicit action", () => {
  const { app, requests, stopped } = open({ ...initial, setup: { phase: "prompt" } })
  assert.ok(app.find("Set up Maia-3"))
  assert.deepEqual(requests, [])
  app.press("enter")
  assert.deepEqual(requests.pop(), { type: "install" })
  app.press("escape")
  assert.ok(stopped())
})
