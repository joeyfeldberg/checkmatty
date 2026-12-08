# Checkmatty

Terminal chess with animated pixel-art pieces, a live scoresheet, and replay.
Play locally or against [Maia-3](https://github.com/CSSLab/maia3).

<table>
  <tr>
    <td width="50%"><img src="docs/checkmatty-midnight.png" alt="Checkmatty in dark mode with cyan and magenta pieces"></td>
    <td width="50%"><img src="docs/checkmatty.png" alt="Checkmatty with the default Club board and pieces"></td>
  </tr>
</table>

## Install

```sh
brew install joeyfeldberg/tap/checkmatty
checkmatty
```

For a manual install, extract a [release archive](https://github.com/joeyfeldberg/checkmatty/releases/latest)
and run `./checkmatty/checkmatty` with Node.js 24+.
To run from source with Node.js 24+ and Rust 1.88+, use `npm ci && npm start`.

Choose **Local play** for two players at one terminal, or **Play Maia-3** to
choose your side and rating. Maia downloads its model on first use and requires
`uv`, which Homebrew installs automatically. Choose **Launch last mode** to skip
the menu on startup.

## Controls

| Input | Action |
| --- | --- |
| Click or arrows + `Enter` | Select a piece or destination |
| `m` / `Esc` | Open the main menu / resume |
| `t` | Themes and motion |
| Click a move or press `[` / `]` | Review the game |
| `u` | Undo |
| `?` | Show all controls |
| `q` | Quit |

For full-resolution pieces, use Kitty, Ghostty, or another terminal that
supports the Kitty graphics protocol. Run `checkmatty --help` for launch options.

Built with [TUI SDK](https://tui-sdk.dev/docs). Maia-3 is installed separately and
licensed under [AGPL-3.0](https://github.com/CSSLab/maia3/blob/main/LICENSE).
