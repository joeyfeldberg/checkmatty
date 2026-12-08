# Checkmatty

Terminal chess with animated pixel-art pieces, a live scoresheet, and replay.
Play locally or against [Maia-3](https://github.com/CSSLab/maia3).

![Checkmatty showing the default Club theme and scoresheet after White castles](docs/checkmatty.png)

## Quick start

Requires Node.js 24+, Rust 1.88+, and a UTF-8 terminal.

```sh
npm ci
npm start
```

Choose **Local play** for two players at one terminal, or **Play Maia-3** to
choose your side and rating. Maia's first-time setup requires `uv` and an
internet connection. Choose **Launch last mode** to skip the menu on startup.

## Controls

| Input | Action |
| --- | --- |
| Click or arrows + `Enter` | Select a piece or destination |
| `m` / `Esc` | Open the main menu / resume |
| `t` | Mix board, piece, and interface themes |
| Click a move or press `[` / `]` | Review the game |
| `u` | Undo |
| `?` | Show all controls |
| `q` | Quit |

**Club** is the default board and piece set. The Interface tab changes the
menus and scoresheet and saves your choice for next time.

This dark setup mixes the **Midnight** interface, **Nocturne** board, and
**Afterimage** pieces.

![Checkmatty in dark mode with cyan and magenta pieces after White plays Nxe5](docs/checkmatty-midnight.png)

For full-resolution pieces, use Kitty, Ghostty, or another terminal that
supports the Kitty graphics protocol. Run `npm start -- --help` for launch
options or `cargo run --release` for the Ratatui frontend.

Built with [TUI SDK](https://tui-sdk.dev/docs). Maia-3 is installed separately and
licensed under [AGPL-3.0](https://github.com/CSSLab/maia3/blob/main/LICENSE).
