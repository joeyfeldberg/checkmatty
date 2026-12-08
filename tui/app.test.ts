import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { createTestApp } from "tui"
import { createChessApp } from "./app.ts"
import type { Request, Snapshot } from "./model.ts"
import type { MotionStyle } from "./motion.ts"
import { readPreferences, writePreferences, type Preferences } from "./preferences.ts"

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

function session(requests: Request[], flags: string[] = [], dataDir?: string): Snapshot[] {
  const result = spawnSync("cargo", ["run", "--quiet", "--bin", "chess-tui", "--", "--stdio", ...flags], {
    input: requests.map((request) => JSON.stringify(request)).join("\n") + "\n",
    encoding: "utf8",
    env: dataDir ? { ...process.env, CHESS_TUI_DATA_DIR: dataDir } : process.env,
    timeout: 120_000,
  })
  assert.equal(result.status, 0, result.error?.message ?? result.stderr)
  return result.stdout.trim().split("\n").map((line) => JSON.parse(line) as Snapshot)
}

const states = session(moves)
const [initial, selected, e4, , e5, , nf3, flipped, undone] = states

function open(snapshot: Snapshot, columns = 80, rows = 24, graphics = false, motion?: MotionStyle) {
  const requests: Request[] = []
  let stopped = false
  const controller = createChessApp((request) => requests.push(request), () => { stopped = true },
    false, false, motion ? { preferences: { startup: "menu", motion }, showMenu: false, save() {} } : undefined)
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

test("the menu starts Maia with the selected side and Elo and remembers it on acknowledgement", () => {
  const requests: Request[] = []
  const saved: Preferences[] = []
  const controller = createChessApp((request) => requests.push(request), () => {}, false, false, {
    preferences: { startup: "menu" },
    showMenu: true,
    save: (preferences) => saved.push(preferences),
  })
  controller.update(initial)
  const app = createTestApp({ ...controller.options, columns: 80, rows: 24 })
  assert.ok(app.find("Choose a game"))
  const startup = app.find("Launch to main menu")!
  app.click(startup.x, startup.y)
  assert.ok(app.find("Launch last mode"))
  const maia = app.find("Play Maia-3")!
  app.click(maia.x, maia.y)
  app.press("right")
  app.press("down")
  app.press("right")
  app.press("down")
  app.press("enter")
  const game = { mode: "maia", side: "black", elo: 1600 } as const
  assert.deepEqual(requests, [{ type: "startGame", game }])
  assert.deepEqual(saved, [{ startup: "last" }])
  controller.update({ ...initial, startedGame: game, setup: { phase: "prompt" } })
  app.resize(80, 24)
  assert.ok(app.find("Set up Maia-3"))
  assert.deepEqual(saved.at(-1), { startup: "last", lastGame: game })
  app.press("escape")
  assert.ok(app.find("Resume game"))
  app.press("escape")
  assert.ok(app.find("Set up Maia-3"))
})

test("returning from the menu resumes play and replacing a game requires confirmation", () => {
  const { app, requests } = open(e4)
  app.press("m")
  const local = app.find("Local play")!
  app.click(local.x, local.y)
  assert.ok(app.find("Replace current game?"))
  app.press("enter")
  app.press("escape")
  assert.ok(app.find("Pawn  e2 → e4"))
  assert.deepEqual(requests, [])
  app.press("m")
  app.press("down")
  app.press("enter")
  app.press("down")
  app.press("enter")
  assert.deepEqual(requests, [{ type: "startGame", game: { mode: "local" } }])
})

test("a saved Maia choice starts once and malformed preferences recover to the menu", (context) => {
  const dataDir = mkdtempSync(join(tmpdir(), "checkmatty-"))
  context.after(() => rmSync(dataDir, { recursive: true, force: true }))
  const path = join(dataDir, "settings.json")
  assert.deepEqual(readPreferences(path), { startup: "menu" })
  const game = { mode: "maia", side: "black", elo: 1700 } as const
  writePreferences(path, { startup: "last", lastGame: game })
  const preferences = readPreferences(path)
  assert.deepEqual(preferences, { startup: "last", lastGame: game })
  const requests: Request[] = []
  const controller = createChessApp((request) => requests.push(request), () => {}, false, false, {
    preferences,
    showMenu: false,
    autoStart: game,
    save: () => assert.fail("Autostart should leave preferences unchanged"),
  })
  controller.update(initial)
  controller.update({ ...initial, startedGame: game })
  assert.deepEqual(requests, [{ type: "startGame", game }])
  writeFileSync(path, "{invalid")
  assert.deepEqual(readPreferences(path), { startup: "menu" })

  const [, from, moved, rejected, maia, local] = session([
    { type: "activate" },
    { type: "square", square: "e4" },
    { type: "startGame", game: { mode: "maia", side: "black", elo: 500 } },
    { type: "startGame", game },
    { type: "startGame", game: { mode: "local" } },
    { type: "quit" },
  ], ["--graphics", "unicode"], dataDir)
  assert.equal(from.selected, "e2")
  assert.equal(rejected.fen, moved.fen)
  assert.match(rejected.startError ?? "", /between 600 and 2600/)
  assert.deepEqual(maia.setup, { phase: "prompt" })
  assert.equal(maia.engineSide, "w")
  assert.deepEqual(maia.startedGame, game)
  assert.equal(local.engineSide, null)
  assert.equal(local.setup, null)
  assert.deepEqual(local.journal, [])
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

test("Letterpress adds endpoint ink in both renderers and settles to the standard board", () => {
  for (const graphics of [false, true]) {
    const standard = open(initial, 160, 56, graphics)
    const letterpress = open(initial, 160, 56, graphics, "letterpress")
    const off = open(initial, 160, 56, graphics, "off")
    const forcedOff = open(initial, 160, 56, graphics, "letterpress")
    for (const view of [standard, letterpress, off, forcedOff]) {
      view.controller.update(view === forcedOff ? { ...e4, animate: false } : e4)
      view.app.resize(160, 56)
    }
    const tile = (app: typeof standard.app, row: number) => Array.from({ length: 72 }, (_, i) => {
      const { bg, text } = app.cell(106 + i % 12, row + Math.floor(i / 12))
      return { bg, text }
    })
    assert.deepEqual(off.app.screen(), forcedOff.app.screen())
    assert.notDeepEqual(letterpress.app.screen(), off.app.screen())

    standard.app.advance(48)
    letterpress.app.advance(48)
    assert.notDeepEqual(tile(letterpress.app, 39), tile(standard.app, 39))
    standard.app.advance(104)
    letterpress.app.advance(104)
    assert.notDeepEqual(tile(letterpress.app, 27), tile(standard.app, 27))
    letterpress.app.advance(200)
    assert.deepEqual(letterpress.app.screen(), off.app.screen())
    assert.deepEqual(tile(letterpress.app, 27), tile(off.app, 27))
    assert.deepEqual(tile(letterpress.app, 39), tile(off.app, 39))

    letterpress.controller.update(initial)
    letterpress.controller.update(e4)
    letterpress.app.resize(160, 56)
    letterpress.app.advance(152)
    letterpress.controller.update(e5)
    letterpress.app.resize(160, 56)
    off.controller.update(e5)
    off.app.resize(160, 56)
    assert.deepEqual(tile(letterpress.app, 27), tile(off.app, 27))
  }
})

test("the Motion tab saves an explicit Letterpress or Off preference", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "checkmatty-motion-"))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, "settings.json")
  const requests: Request[] = []
  const create = () => {
    const controller = createChessApp((request) => requests.push(request), () => {}, false, false, {
      preferences: readPreferences(path), showMenu: false, save: (prefs) => writePreferences(path, prefs),
    })
    controller.update(initial)
    const app = createTestApp({ ...controller.options, columns: 100, rows: 30 })
    app.press("t")
    app.press("shift+tab")
    return app
  }
  const app = create()
  assert.ok(app.find("✓ Standard"))
  app.press("down")
  app.press("enter")
  assert.equal(readPreferences(path).motion, "letterpress")
  assert.ok(create().find("✓ Letterpress"))
  app.press("down")
  app.press("enter")
  assert.equal(readPreferences(path).motion, "off")
  assert.ok(create().find("✓ Off"))
  assert.deepEqual(requests, [])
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
  assert.ok(app.find("CHECKMATTY"))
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
  assert.equal(app.cell(37, 3).bg, "#ecead1")
  assert.equal(app.cell(42, 3).bg, "#7d9768")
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
  const [starting, board, pieces, club] = session([
    { type: "appearance", board: "nocturne" },
    { type: "appearance", pieces: "blueprint" },
    { type: "appearance", board: "club", pieces: "club" },
    { type: "quit" },
  ])
  const [cli] = session([{ type: "quit" }], ["--board-theme", "kiln", "--piece-theme", "alpine"])
  assert.deepEqual(starting.themes?.map(({ id }) => id), [
    "club", "art-deco", "nocturne", "kiln", "afterimage", "alpine", "blueprint",
  ])
  assert.deepEqual(starting.appearance, { board: "club", pieces: "club" })
  assert.deepEqual(board.appearance, { board: "nocturne", pieces: "club" })
  assert.equal(board.pieceAtlas, undefined)
  assert.deepEqual(pieces.appearance, { board: "nocturne", pieces: "blueprint" })
  assert.ok(pieces.pieceAtlas)
  assert.notEqual(pieces.pieceAtlas.data, starting.pieceAtlas?.data)
  assert.equal(pieces.fen, starting.fen)
  assert.equal(pieces.revision, starting.revision)
  assert.deepEqual(club.appearance, { board: "club", pieces: "club" })
  assert.ok(club.pieceAtlas)
  assert.equal(club.pieceAtlas.data, starting.pieceAtlas?.data)
  assert.deepEqual(cli.appearance, { board: "kiln", pieces: "alpine" })

  const { app, controller, requests } = open(starting, 80, 24, true)
  const menu = app.find("t Themes")
  assert.ok(menu)
  app.click(menu.x, menu.y)
  app.press("down")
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

test("interface palettes apply from the main menu and persist independently of the board", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "checkmatty-interface-"))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, "settings.json")
  const requests: Request[] = []
  const create = () => {
    const controller = createChessApp((request) => requests.push(request), () => {}, false, false, {
      preferences: readPreferences(path), showMenu: true, save: (preferences) => writePreferences(path, preferences),
    })
    controller.update(initial)
    return createTestApp({ ...controller.options, columns: 100, rows: 30 })
  }
  const app = create()
  const boardColor = app.cell(62, 7).bg
  assert.equal(app.cell(0, 0).bg, "#f1e9d6")
  const appearance = app.find("Appearance")!
  app.click(appearance.x, appearance.y)
  app.press("tab")
  app.press("tab")
  const midnight = app.find("Midnight")!
  app.click(midnight.x, midnight.y)
  assert.equal(app.cell(0, 0).bg, "#121b2c")
  assert.equal(app.cell(62, 7).bg, boardColor)
  assert.equal(readPreferences(path).interfaceTheme, "midnight")

  app.press("escape")
  assert.ok(app.find("Choose a game"))
  assert.deepEqual(requests, [])
  assert.equal(create().cell(0, 0).bg, "#121b2c")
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
  assert.ok(app.find("Choose a game"))
  app.press("q")
  assert.ok(stopped())
})
