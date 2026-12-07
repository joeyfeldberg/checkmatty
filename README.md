# Gambit Press

Terminal chess with animated pixel-art pieces, a live scoresheet, and replay.
Play locally or against [Maia-3](https://github.com/CSSLab/maia3).

![Gambit Press in Orca showing the Art Deco pieces and scoresheet after White castles](docs/gambit-press.png)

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
| `t` | Switch board and piece themes independently |
| Click a move or press `[` / `]` | Review the game |
| `u` | Undo |
| `?` | Show all controls |
| `q` | Quit |

Kitty, Ghostty, and Orca with **Inline Images** enabled can display the
full-resolution pieces. Use `npm start -- --help` for launch options, or
`cargo run --release` for the Ratatui frontend.

Built with [TUI SDK](https://tui-sdk.dev/docs). Maia-3 is installed separately and
licensed under [AGPL-3.0](https://github.com/CSSLab/maia3/blob/main/LICENSE).
