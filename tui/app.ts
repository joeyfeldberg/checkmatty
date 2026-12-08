import { type AppOptions, type Frame, type Key, type Mouse, type Rect } from "tui"
import { appearanceParts, type AppearancePart, type ThemePicker } from "./appearance.ts"
import { loadAtlas, type PieceAtlas } from "./board.ts"
import { menuRows, type GameMenu, type MenuAction } from "./game-menu.ts"
import { pgn, squareAt, type Direction, type GameChoice, type JournalMove, type Promotion, type Request, type SavedGame, type Snapshot, type Theme } from "./model.ts"
import { motionAt, motionStyles, moveCue, type MoveCue } from "./motion.ts"
import { interfaceThemes } from "./palette.ts"
import type { Preferences } from "./preferences.ts"
import { displayedPosition, render, type Dialog, type HitAction, type Surface } from "./view.ts"

const directions = new Map<string, Direction>([
  ["left", "left"], ["right", "right"], ["up", "up"], ["down", "down"],
  ["h", "left"], ["l", "right"], ["k", "up"], ["j", "down"],
])
const promotions = new Map<string, Promotion>([
  ["q", "queen"], ["r", "rook"], ["b", "bishop"], ["n", "knight"],
])
const replayInterval = 640

interface StartupOptions {
  preferences: Preferences
  showMenu: boolean
  autoStart?: SavedGame
  configuredEngine?: boolean
  save: (preferences: Preferences) => void
}

export function createChessApp(
  send: (request: Request) => void, quit: () => void, monochrome = false, orcaImages = false,
  startup?: StartupOptions,
) {
  let snapshot: Snapshot | null = null
  let journal: JournalMove[] = []
  let surface: Surface = { hits: [] }
  let replay: number | null = null
  let localDialog: Dialog | null = null
  let notice = ""
  let error = ""
  const atlases = new Map<string, PieceAtlas>()
  let themes: Theme[] = []
  let themePicker: ThemePicker = { part: "board", index: 0 }
  let cue: MoveCue | null = null
  let cueStart: number | null = null
  let selection: { start: number | null } | null = null
  let playing = false
  let playAt: number | null = null
  let frameSize = ""
  let preferences: Preferences = startup?.preferences ?? { startup: "menu" }
  let autoStart = startup?.autoStart
  let hasGame = !startup?.showMenu && !autoStart
  let menu = startup?.showMenu ? newMenu() : null
  let rememberPendingGame = false

  const currentInterface = () => preferences.interfaceTheme ?? interfaceThemes[0].id
  const currentMotion = () => preferences.motion ?? motionStyles[0].id
  const animationsEnabled = () => snapshot?.animate && !monochrome && currentMotion() !== "off"
  const dialog = (): Dialog | null => {
    if (localDialog === "appearance") return localDialog
    return menu ? null : snapshot?.setup ? "setup" : snapshot?.promotion ? "promotion" : localDialog
  }

  function newMenu(): GameMenu {
    const previous = preferences.lastGame
    return {
      page: "main", focus: !hasGame && previous?.mode === "maia" ? 1 : 0,
      maia: previous?.mode === "maia" ? previous : { mode: "maia", side: "white", elo: 1500 },
      canResume: hasGame, configured: startup?.configuredEngine ?? false,
      pending: false, message: "",
    }
  }

  function openMenu() {
    menu = newMenu()
    localDialog = null
    pause()
  }

  function save(next: Preferences) {
    try {
      startup?.save(next)
      preferences = next
    } catch {
      const message = "Could not save preferences."
      if (menu) menu.message = message
      else notice = message
    }
  }

  function startGame(game: GameChoice, remember: boolean) {
    if (!menu || menu.pending || error || !snapshot) return
    menu.pending = true
    rememberPendingGame = remember
    issue({ type: "startGame", game })
  }

  function chooseGame(choice: GameChoice) {
    if (!menu) return
    if (hasGame && journal.length) {
      menu.page = "confirm"
      menu.focus = 0
      menu.choice = choice
    } else startGame(choice, true)
  }

  function menuAction(action: MenuAction) {
    if (!menu || menu.pending) return true
    menu.message = ""
    switch (action) {
      case "resume":
        menu = null
        break
      case "local":
      case "configured":
        chooseGame({ mode: action })
        break
      case "maia":
        menu.page = "maia"
        menu.focus = 0
        break
      case "startup":
        save({ ...preferences, startup: preferences.startup === "menu" ? "last" : "menu" })
        break
      case "themes":
        openThemes()
        break
      case "side":
        menu.maia = { ...menu.maia, side: menu.maia.side === "white" ? "black" : "white" }
        break
      case "eloDown":
      case "eloUp":
        menu.maia = { ...menu.maia, elo: Math.max(600, Math.min(2600, menu.maia.elo + (action === "eloUp" ? 100 : -100))) }
        break
      case "play":
        chooseGame(menu.maia)
        break
      case "confirm":
        if (menu.choice) startGame(menu.choice, true)
        break
      case "back":
        if (menu.page === "main") {
          if (hasGame) menu = null
        } else {
          menu.page = "main"
          menu.focus = 0
        }
        break
    }
    return true
  }

  function menuKey(input: string, alone: boolean) {
    if (!menu || menu.pending || error) return false
    if (input === "escape" || input === "m") return menuAction("back")
    if (input === "t" && menu.page === "main") return menuAction("themes")
    const items = menuRows(menu, preferences)
    if (["up", "down", "j", "k", "tab"].includes(input)) {
      const delta = input === "up" || input === "k" ? -1 : 1
      menu.focus = (menu.focus + delta + items.length) % items.length
      return true
    }
    const { action } = items[menu.focus]
    if (input === "left" || input === "right") {
      if (action === "eloUp") return menuAction(input === "left" ? "eloDown" : "eloUp")
      if (action === "side" || action === "startup") return menuAction(action)
    }
    return alone && (input === "enter" || input === " ") && menuAction(action)
  }

  function beginCue(move?: JournalMove, before?: string, forward = true) {
    cue = animationsEnabled() && move && before ? moveCue(move, before, forward, currentMotion()) : null
    cueStart = null
  }

  function update(next: Snapshot) {
    const previous = snapshot
    snapshot = next
    if (!next.selected) selection = null
    else if (animationsEnabled() && next.selected !== previous?.selected) selection = { start: null }
    if (next.themes) themes = next.themes
    if (next.pieceAtlas && !atlases.has(next.appearance.pieces)) {
      const atlas = loadAtlas(next.pieceAtlas)
      if (atlas) atlases.set(next.appearance.pieces, atlas)
    }
    if (!menu && (next.setup || next.promotion)) localDialog = null
    if (next.journal) {
      const previousLength = journal.length
      journal = next.journal
      if (journal.length < previousLength && replay !== null && replay >= journal.length) {
        replay = null
        pause()
      }
      if (replay === null) {
        if (previous && journal.length === previousLength + 1) beginCue(journal.at(-1), previous.fen)
        else beginCue()
      }
      notice = ""
    }
    if (next.startedGame) {
      menu = null
      hasGame = true
      replay = null
      pause()
      beginCue()
      if (rememberPendingGame && next.startedGame.mode !== "configured") {
        save({ ...preferences, lastGame: next.startedGame })
      }
      rememberPendingGame = false
    }
    if (next.startError && menu) {
      menu.pending = false
      menu.message = next.startError
      rememberPendingGame = false
    }
    if (autoStart) {
      const game = autoStart
      autoStart = undefined
      openMenu()
      startGame(game, false)
    }
  }

  function pause() {
    playing = false
    playAt = null
  }

  function showPly(ply: number, animate = false) {
    const from = replay ?? journal.length
    if (!journal.length || ply > journal.length) {
      replay = null
    } else {
      replay = Math.max(0, ply)
    }
    if (animate && replay !== null && Math.abs(from - replay) === 1) {
      const index = Math.max(from, replay) - 1
      beginCue(journal[index], journal[index - 1]?.fen ?? snapshot?.initialFen, replay > from)
    } else {
      beginCue()
    }
    notice = ""
  }

  function step(delta: number) {
    pause()
    showPly((replay ?? journal.length) + delta, true)
  }

  function togglePlayback() {
    if (!journal.length || replay === null) return
    if (playing) {
      pause()
      return
    }
    if (replay === journal.length) showPly(0)
    playing = true
    playAt = null
  }

  function tickPlayback(frame: Frame) {
    if (!playing || replay === null) return
    playAt ??= frame.time + replayInterval
    if (frame.time >= playAt) {
      showPly(replay + 1, true)
      playAt = frame.time + replayInterval
      if (replay === journal.length) pause()
    }
    if (playing) frame.animate()
  }

  function issue(request: Request) {
    notice = ""
    if (request.type !== "cursor") beginCue()
    if (!error) send(request)
  }

  function choicesFor(part: AppearancePart): readonly { id: string }[] {
    if (part === "interface") return interfaceThemes
    if (part === "motion") return motionStyles
    return themes
  }

  function focusPart(part: AppearancePart) {
    const selected = part === "motion" ? currentMotion() : part === "interface" ? currentInterface() : snapshot?.appearance[part]
    themePicker = { part, index: Math.max(0, choicesFor(part).findIndex((theme) => theme.id === selected)) }
  }

  function openThemes() {
    if (!themes.length) return
    focusPart("board")
    localDialog = "appearance"
  }

  function chooseTheme(index: number) {
    if (themePicker.part === "motion") {
      const style = motionStyles[index]
      if (!style) return
      themePicker.index = index
      if (style.id !== currentMotion()) save({ ...preferences, motion: style.id })
      return
    }
    if (themePicker.part === "interface") {
      const theme = interfaceThemes[index]
      if (!theme) return
      themePicker.index = index
      if (theme.id !== currentInterface()) save({ ...preferences, interfaceTheme: theme.id })
      return
    }
    const theme = themes[index]
    if (!theme) return
    themePicker.index = index
    issue({ type: "appearance", [themePicker.part]: theme.id })
  }

  function dialogAction(action: string) {
    if (action === "quit") {
      quit()
    } else if (action === "install") {
      if (snapshot?.setup?.phase !== "installing") issue({ type: "install" })
    } else if (action === "menu") {
      openMenu()
    } else if (action === "confirm") {
      localDialog = null
      issue({ type: "newGame" })
    } else if (action === "close") {
      if (dialog() === "promotion") issue({ type: "cancel" })
      localDialog = null
    } else {
      const piece = [...promotions.values()].find((piece) => piece === action)
      if (piece) issue({ type: "promote", piece })
    }
    return true
  }

  function hit(action: HitAction) {
    if (action.type === "review") {
      pause()
      showPly(action.ply)
    }
    if (action.type === "playback") togglePlayback()
    if (action.type === "step") step(action.delta)
    if (action.type === "help") localDialog = "help"
    if (action.type === "themes") openThemes()
    if (action.type === "menu") openMenu()
    if (action.type === "gameChoice" && menu) {
      menu.focus = action.index
      return menuAction(action.value)
    }
    if (action.type === "themePart") focusPart(action.part)
    if (action.type === "themeChoice") chooseTheme(action.index)
    if (action.type === "dialog") return dialogAction(action.value)
    return true
  }

  function mouse(event: Mouse) {
    if (!snapshot) return false
    const openDialog = dialog()
    if (event.action === "press" && event.button === "right") {
      if (menu && !openDialog) return menuAction("back")
      if (openDialog === "setup") return dialogAction("menu")
      if (openDialog) return dialogAction("close")
      if (replay !== null) {
        pause()
        showPly(journal.length + 1)
      }
      else issue({ type: "cancel" })
      return true
    }
    if (!openDialog && !menu && surface.rail && contains(surface.rail, event)
      && (event.action === "scroll-up" || event.action === "scroll-down")) {
      step(event.action === "scroll-up" ? -1 : 1)
      return true
    }
    const timelineDrag = event.action === "drag" && event.button === "left"
    if (!timelineDrag && (event.action !== "press" || event.button !== "left")) return false
    const target = surface.hits.find(({ rect }) => contains(rect, event))
    if (target && (!timelineDrag || target.action.type === "review")) return hit(target.action)
    if (timelineDrag || openDialog || menu || replay !== null || !surface.board) return false
    const { x, y, tileWidth, tileHeight } = surface.board
    const col = Math.floor((event.x - x) / tileWidth)
    const row = Math.floor((event.y - y) / tileHeight)
    if (col < 0 || col >= 8 || row < 0 || row >= 8) return false
    issue({ type: "square", square: squareAt(col, row, snapshot.flipped) })
    return true
  }

  function keys(key: Key, frame: Frame) {
    if (key.mouse) return mouse(key.mouse)
    if (key.event === "release" || key.ctrl || key.alt) return false
    const input = key.name === "char" ? key.text.toLowerCase() : key.name
    const openDialog = dialog()
    if (key.event === "repeat" && (openDialog !== null && openDialog !== "appearance" || !directions.has(input))) return false
    if (openDialog === "promotion") {
      if (input === "escape") return dialogAction("close")
      const piece = promotions.get(input)
      return piece ? dialogAction(piece) : false
    }
    if (input === "q") {
      quit()
      return true
    }
    if (menu && !openDialog) return menuKey(input, key.alone)
    if (openDialog === "setup") {
      if (input === "escape" || input === "m") return dialogAction("menu")
      return key.alone && ["enter", " ", "i", "r"].includes(input) && dialogAction("install")
    }
    if (openDialog === "help") {
      return ["escape", "?", "f1", "enter"].includes(input) && dialogAction("close")
    }
    if (openDialog === "newGame") {
      if (input === "enter" && key.alone) return dialogAction("confirm")
      return input === "escape" && dialogAction("close")
    }
    if (openDialog === "appearance") {
      if (input === "escape" || input === "t") return dialogAction("close")
      if (input === "left" || input === "right" || input === "tab") {
        const delta = input === "left" || input === "tab" && key.shift ? -1 : 1
        const next = (appearanceParts.indexOf(themePicker.part) + delta + appearanceParts.length) % appearanceParts.length
        focusPart(appearanceParts[next])
      } else if (input === "up" || input === "down" || input === "j" || input === "k") {
        const delta = input === "up" || input === "k" ? -1 : 1
        const count = choicesFor(themePicker.part).length
        themePicker.index = (themePicker.index + delta + count) % count
      } else if (input === "enter" || input === " ") chooseTheme(themePicker.index)
      else return false
      return true
    }
    if (!snapshot) return false
    if (input === "m") return dialogAction("menu")
    if (input === "t") {
      openThemes()
      return true
    }
    if (input === "?" || input === "f1") {
      localDialog = "help"
      return true
    }
    if (input === "y" || input === "p") {
      const position = displayedPosition(snapshot, journal, replay)!
      frame.copy(input === "y" ? position.fen : pgn(snapshot, journal))
      notice = input === "y" ? "Copied position FEN" : "Copied game PGN"
      return true
    }
    if (input === "[" || input === "]") {
      step(input === "[" ? -1 : 1)
      return true
    }
    if (input === "tab" || input === "home" || input === "end") {
      pause()
      showPly(input === "home" ? 0 : input === "tab" && replay === null ? journal.length - 1 : journal.length + 1)
      return true
    }
    if (input === "f" || input === "c") {
      pause()
      issue({ type: input === "f" ? "flip" : "coordinates" })
      return true
    }
    if (replay !== null) {
      if (input === " ") togglePlayback()
      else if (input === "escape" || input === "enter") {
        pause()
        showPly(journal.length + 1)
      }
      else if (input === "left" || input === "right") step(input === "left" ? -1 : 1)
      else return false
      return true
    }
    const direction = directions.get(input)
    if (direction) {
      issue({ type: "cursor", direction })
      return true
    }
    switch (input) {
      case "enter":
      case " ":
        issue({ type: "activate" })
        return true
      case "escape":
        issue({ type: "cancel" })
        return true
      case "u":
        issue({ type: "undo" })
        return true
      case "n":
        if (journal.length) localDialog = "newGame"
        else issue({ type: "newGame" })
        return true
      default:
        return false
    }
  }

  const options: AppOptions = {
    mouse: true,
    keys,
    view(frame) {
      // The SDK's environment allowlist misses Orca even when its live query succeeds.
      if (orcaImages) frame.graphics = true
      const openDialog = dialog()
      const size = `${frame.rect.columns}×${frame.rect.rows}`
      if (openDialog || menu || (frameSize && frameSize !== size)) {
        pause()
        beginCue()
        selection = null
      }
      frameSize = size
      if (!openDialog && !menu) tickPlayback(frame)
      const motion = cue ? motionAt(cue, frame.time - (cueStart ??= frame.time)) : null
      if (motion) frame.animate()
      else cue = null
      const selectionTime = selection && replay === null
        ? frame.time - (selection.start ??= frame.time)
        : null
      if (selectionTime !== null && selectionTime < 104) frame.animate()
      else selection = null
      surface = render(frame, {
        snapshot,
        position: displayedPosition(snapshot, journal, replay),
        atlas: snapshot ? atlases.get(snapshot.appearance.pieces) ?? null : null,
        themes, themePicker, menu, preferences,
        interfaceTheme: currentInterface(),
        motionStyle: currentMotion(),
        journal, replay, playing, dialog: openDialog, notice, error, monochrome, motion, selectionTime,
      })
    },
  }

  return {
    options,
    update,
    fail(message: string) {
      error = message
      if (menu) {
        menu.pending = false
        menu.message = message
      }
      localDialog = null
      if (snapshot) snapshot = { ...snapshot, setup: null, promotion: null }
    },
  }
}

function contains(rect: Rect, point: { x: number; y: number }) {
  return point.x >= rect.x && point.x < rect.x + rect.columns
    && point.y >= rect.y && point.y < rect.y + rect.rows
}
