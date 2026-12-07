# Gambit Press

A terminal chess room built with [TUI SDK](https://tui-sdk.dev/docs) and
laid out like a printed tournament broadside. On one side, the latest move
appears in large vermilion algebraic type above the scoresheet. The board
pairs Art Deco pixel pieces with a matching mark on the move's destination.

## Run

Requires Node.js 24 or newer, Rust 1.88 or newer, and a UTF-8 terminal.
True color gives the board its full palette.

```sh
npm ci
npm start
```

The launcher builds and starts the local Rust game session through Cargo.
The SDK draws the board, handles input, and animates moves, including both
pieces during castling. A knight lifts, a capture resolves at contact, and
the landing inks the move into the headline. Kitty and Ghostty display the
192 × 192 pixel-art tiles automatically. Orca also uses them when
its active terminal reports Kitty graphics support. Enable **Inline Images**
under **Settings → Terminal** in Orca for that path.

The automatic color fallback fits four spatial samples into each terminal
cell with solid quadrant glyphs, and uses standard chess glyphs when space
is tight. Choose `npm start -- --graphics halfblocks` for two samples per
cell, `--graphics unicode` for glyphs, or `--no-animation` for immediate moves.

## Main menu

Choose **Local play** for two players at one terminal or **Play Maia-3** to
pick your side and rating. Press `m` during a game to return to the menu,
then choose **Resume game** or press `Esc` to continue where you left off.

Switch **Launch to main menu** to **Launch last mode** to start a fresh game
in your last selected mode each time. Maia's side and rating carry over.
Passing `--engine` starts the requested opponent directly for that launch.

## Board and piece themes

Press `t` to open the theme picker. Use `Tab` to switch between **Board** and
**Pieces**, then browse with the arrow keys and apply with `Enter`. You can
also click the tabs and any theme. The board remains visible beside the
picker when there is room.

Art Deco, Nocturne, Kiln, Afterimage, Alpine, and Blueprint each include a
board palette and a piece set. Mix any board with any set. To start with a
specific combination, use:

```sh
npm start -- --board-theme nocturne --piece-theme kiln
```

## Review play

Click any move in the scoresheet or scrub the event ruler to see that position.
The ruler marks captures with `×` and checks with `+`. Step backward or forward
with `[` and `]`, press `Space` to play or pause while reviewing, and press
`Esc` to return to the live board. Playback pauses at the end of the score.
Press `y` to copy the displayed position as FEN or `p` to copy the game as PGN
in terminals that allow OSC 52 clipboard writes.

Rust owns legal play, SAN, undo, checkmate, and draw adjudication. Both
frontends use the same local game and asynchronous UCI engine session.

### Rust frontend and inline graphics

The Ratatui frontend is available directly through Cargo. It supports Kitty
graphics (including Ghostty), Sixel, iTerm2, half blocks, and Unicode.

```sh
cargo run --release
```

Or install the binary from this checkout:

```sh
cargo install --path .
chess-tui
```

Select a renderer explicitly when useful:

```sh
chess-tui --graphics auto
chess-tui --graphics kitty
chess-tui --graphics halfblocks
chess-tui --graphics unicode
```

| Mode | Behavior |
| --- | --- |
| `auto` | Queries the terminal with an absolute deadline, uses the detected Kitty, Sixel, iTerm2, or half-block protocol, and recognizes direct Ghostty sessions when the query is inconclusive. |
| `kitty` | Uses Kitty graphics in a direct local terminal even when probing is inconclusive; positive contrary capability reports and unconfirmed tmux/SSH sessions still fail safely. |
| `halfblocks` | Uses flat, two-tone pixel pieces encoded as true-color Unicode half blocks; requires no inline-image protocol. |
| `unicode` | Draws multi-cell piece silhouettes directly when space permits, falls back to chess glyphs in cramped cells, and performs no graphics-protocol query. |

Raster modes interpolate moves with a short app-driven animation;
`--no-animation` makes every move immediate. The Unicode renderer is always
immediate. The app does not yet use Kitty's terminal-owned animation objects,
so current transitions work consistently across all raster backends rather
than depending on terminal-native animation support.

The status rail reports whether the negotiated raster backend is still
`preparing` or is actually `ready`, so a cell fallback is no longer mistaken
for active Kitty graphics.

## Play against Maia-3

[Maia-3](https://github.com/CSSLab/maia3) is trained to predict moves humans at
a chosen rating would play. This feels substantially more human than a strong
search engine that occasionally injects an artificial mistake. The CPU-friendly
5M model is the default preset.

The managed preset requires [`uv`](https://docs.astral.sh/uv/getting-started/installation/)
on `PATH` for initial setup.

Choose **Play Maia-3** from the main menu, or launch directly with:

```sh
npm start -- --engine maia --engine-elo 1500
```

On the first run, chess-tui opens an in-terminal confirmation before downloading
anything. After confirmation it uses `uv` to create an isolated, app-owned
Python environment, installs a pinned archive of the official Maia-3 source,
and prefetches a pinned snapshot of the 5M model. Progress remains visible in
the TUI. Later runs reuse that installation and model automatically.

The initial setup needs network access and may be a large download: the model
itself is comparatively small, but the isolated Python runtime and Maia's
PyTorch dependencies are not. If `uv` is unavailable or setup fails, the TUI
shows the error and lets you retry; the game never silently hangs. Install
`uv`, or point `CHESS_TUI_UV` at its executable. Managed files and caches live
under the operating system's application-data directory, separate from your
global Python installation. Set `CHESS_TUI_DATA_DIR` to choose another
location.

`--engine maia` launches `maia3-uci` with the 5M model and reconstructed move
history. Ratings from 600 through 2600 are supported. Use
`--human-color black` to let Maia open as White. `--engine-temperature 0`
makes its choices deterministic; the default of `1` samples the learned human
move distribution.

The Elo, temperature, and top-p flags belong to the Maia preset. For another
engine, pass its native settings with repeatable `--engine-option=NAME=VALUE`
arguments instead.

Any UCI engine can be used by naming its executable directly:

```sh
npm start -- \
  --engine stockfish \
  --engine-option=UCI_LimitStrength=true \
  --engine-option=UCI_Elo=1600 \
  --engine-movetime-ms 500
```

Custom engines remain external executables and must be available on `PATH` (or
be passed by path); chess-tui only manages installation for the exact `maia`
preset. Engine startup and thinking happen off the UI thread, and every returned
move must pass the local Rust rules engine before it reaches the board. Startup
failures remain visible in the UI and disable moves instead of leaving the board
apparently frozen.

Maia-3 is developed by the [Maia Chess team](https://www.maiachess.com/) and is
installed as separate software from its pinned
[official source](https://github.com/CSSLab/maia3). It is licensed under
[AGPL-3.0](https://github.com/CSSLab/maia3/blob/main/LICENSE).

## Controls

| Input | Action |
| --- | --- |
| Arrow keys or `h` `j` `k` `l` | Move the board cursor |
| `Enter` or `Space` | Select a piece or destination during play |
| Left click | Select a square, a journal move, or a dialog action |
| `[` or `]` | Step backward or forward through the journal |
| `Space` in replay | Play or pause the scoresheet |
| `Tab` | Switch between replay and the live board |
| `Home` or `End` | Jump to the opening position or live board |
| `y` or `p` | Copy the displayed position as FEN or the game as PGN |
| `Esc` or right click | Return to live play, cancel a selection, or close a dialog |
| `q` `r` `b` `n` | Choose queen, rook, bishop, or knight during promotion |
| `u` | Undo one move, or the previous human turn in engine games |
| `f` | Flip the board |
| `c` | Toggle coordinates |
| `t` | Choose board and piece themes independently |
| `m` | Open the main menu |
| `n` | Start a new game |
| `?` | Toggle the controls overlay |
| `q` or `Ctrl-C` | Quit |

## Development

Run the SDK checks and Rust validation:

```sh
npm run typecheck
npm test
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-targets
cargo build --release
```

The SDK tests exercise its screen and controls through `createTestApp` and
play moves through the Rust session's JSON-lines transport. The Rust suite
covers rules, engine integration, and the Ratatui renderer.

Generate detailed and low-resolution compositor previews for visual inspection:

```sh
cargo run --example render_preview -- chess-preview.png
cargo run --example render_preview -- chess-pixel-preview.png pixel 480
cargo run --example piece_gallery -- chess-piece-gallery.png 768
```

Render a deterministic terminal-cell layout preview as SVG:

```sh
cargo run --example ui_preview -- chess-ui-preview.svg 80 24
```
