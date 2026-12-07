//! JSON-lines transport for the TypeScript TUI. The Rust reducer is the only
//! writer of the live game, regardless of which frontend is attached.

use std::{
    io::{self, BufRead, Write},
    sync::mpsc::{self, RecvTimeoutError},
    thread,
    time::Duration,
};

use base64::{Engine, engine::general_purpose::STANDARD};
use color_eyre::eyre::{Result, bail};
use flate2::{Compression, write::ZlibEncoder};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    app::{App, Command, EngineSetupState},
    chess::{CastleSide, Color, GameStatus, Piece, Square},
    cli::{Cli, GraphicsMode, HumanColor},
    render::{Orientation, PRESS_TILE_SIZE, press_piece_atlas},
    terminal::{GameSession, LoopControl},
    themes::{Appearance, THEMES, ThemeId},
};

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Request {
    Cursor {
        direction: Direction,
    },
    Activate,
    Square {
        square: String,
    },
    Cancel,
    Promote {
        piece: Promotion,
    },
    Undo,
    NewGame,
    StartGame {
        game: GameChoice,
    },
    Flip,
    Coordinates,
    Appearance {
        board: Option<ThemeId>,
        pieces: Option<ThemeId>,
    },
    Install,
    Quit,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(tag = "mode", rename_all = "camelCase")]
enum GameChoice {
    Local,
    Maia { side: GameSide, elo: u16 },
    Configured,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum GameSide {
    White,
    Black,
}

impl GameChoice {
    fn start(self, original: &Cli) -> Result<GameSession> {
        let mut cli = original.clone();
        match self {
            Self::Local => cli.engine = None,
            Self::Configured => {
                if cli.engine.is_none() {
                    bail!("Start Gambit Press with --engine to select a configured opponent.");
                }
            }
            Self::Maia { side, elo } => {
                if !(600..=2600).contains(&elo) {
                    bail!("Choose a Maia rating between 600 and 2600 Elo.");
                }
                if !cli
                    .engine
                    .as_deref()
                    .is_some_and(|engine| engine.eq_ignore_ascii_case("maia"))
                {
                    cli.engine_args.clear();
                    cli.engine_options.clear();
                    cli.engine_movetime_ms = None;
                    cli.engine_nodes = None;
                }
                cli.engine = Some("maia".into());
                cli.human_color = match side {
                    GameSide::White => HumanColor::White,
                    GameSide::Black => HumanColor::Black,
                };
                cli.engine_elo = Some(elo);
            }
        }
        GameSession::new(&cli)
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Direction {
    Left,
    Right,
    Up,
    Down,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Promotion {
    Queen,
    Rook,
    Bishop,
    Knight,
}

impl Request {
    fn command(self) -> Option<Command> {
        Some(match self {
            Self::Cursor { direction } => {
                let (file_delta, rank_delta) = match direction {
                    Direction::Left => (-1, 0),
                    Direction::Right => (1, 0),
                    Direction::Up => (0, 1),
                    Direction::Down => (0, -1),
                };
                Command::MoveCursor {
                    file_delta,
                    rank_delta,
                }
            }
            Self::Activate => Command::Activate,
            Self::Square { square } => Command::ActivateSquare(square.parse::<Square>().ok()?),
            Self::Cancel => Command::Cancel,
            Self::Promote { piece } => Command::Promote(match piece {
                Promotion::Queen => Piece::Queen,
                Promotion::Rook => Piece::Rook,
                Promotion::Bishop => Piece::Bishop,
                Promotion::Knight => Piece::Knight,
            }),
            Self::Undo => Command::Undo,
            Self::NewGame => Command::NewGame,
            Self::Flip => Command::FlipBoard,
            Self::Coordinates => Command::ToggleCoordinates,
            Self::Appearance { .. } | Self::StartGame { .. } => return None,
            Self::Install => Command::InstallEngine,
            Self::Quit => Command::Quit,
        })
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct JournalMove<'a> {
    san: &'a str,
    from: String,
    to: String,
    fen: String,
    check: bool,
    capture_square: Option<String>,
    rook: Option<[String; 2]>,
}

fn snapshot(
    app: &App,
    cli: &Cli,
    appearance: Appearance,
    include_journal: bool,
) -> serde_json::Value {
    let game = app.game();
    let status = game.status();
    let mut targets = app
        .legal_moves()
        .iter()
        .map(|mv| {
            (
                mv.to,
                game.is_occupied(mv.to)
                    || (mv.from.file() != mv.to.file()
                        && game.en_passant_target() == Some(mv.to)
                        && game
                            .piece_at(mv.from)
                            .is_some_and(|piece| piece.piece == Piece::Pawn)),
            )
        })
        .collect::<Vec<_>>();
    targets.sort_unstable_by_key(|(square, _)| *square);
    targets.dedup_by_key(|(square, _)| *square);
    let targets = targets
        .into_iter()
        .map(|(square, capture)| json!({ "square": square.to_string(), "capture": capture }))
        .collect::<Vec<_>>();
    let setup = app.engine_setup_state().map(|setup| match setup {
        EngineSetupState::InstallPrompt => json!({ "phase": "prompt" }),
        EngineSetupState::Installing { step } => json!({ "phase": "installing", "detail": step }),
        EngineSetupState::Failed { message } => json!({ "phase": "failed", "detail": message }),
    });
    let result = match status {
        GameStatus::Checkmate {
            winner: Color::White,
        } => "1-0",
        GameStatus::Checkmate {
            winner: Color::Black,
        } => "0-1",
        GameStatus::Draw { .. } | GameStatus::Stalemate => "1/2-1/2",
        _ => "*",
    };
    let mut data = json!({
        "revision": app.position_revision(),
        "initialFen": game.initial_fen(),
        "fen": game.fen(),
        "cursor": app.cursor().to_string(),
        "selected": app.selected().map(|square| square.to_string()),
        "targets": targets,
        "flipped": app.orientation() == Orientation::Black,
        "coordinates": app.coordinates_visible(),
        "check": game.in_check(),
        "status": status.to_string(),
        "result": result,
        "message": app.message(),
        "engineSide": app.engine_color().map(|color| if color == Color::White { "w" } else { "b" }),
        "engineName": app.engine_name(),
        "engineTurn": app.is_engine_turn(),
        "engineFailure": app.engine_failure(),
        "setup": setup,
        "promotion": app.pending_promotion().map(|promotion| promotion.to.to_string()),
        "glyphs": cli.graphics == GraphicsMode::Unicode,
        "portable": cli.graphics == GraphicsMode::Halfblocks,
        "animate": !cli.no_animation,
        "appearance": appearance,
    });
    if include_journal {
        let journal = game
            .history()
            .iter()
            .enumerate()
            .map(|(index, record)| {
                let rook = record.castle.map(|castle| {
                    let files = match castle {
                        CastleSide::Kingside => ['h', 'f'],
                        CastleSide::Queenside => ['a', 'd'],
                    };
                    files.map(|file| format!("{file}{}", record.mv.from.rank()))
                });
                JournalMove {
                    san: &record.san,
                    from: record.mv.from.to_string(),
                    to: record.mv.to.to_string(),
                    fen: game
                        .fen_at(index + 1)
                        .expect("history has a matching position"),
                    check: record.gave_check,
                    capture_square: record.capture_square.map(|square| square.to_string()),
                    rook,
                }
            })
            .collect::<Vec<_>>();
        data["journal"] = json!(journal);
    }
    data
}

/// Serve a single chess session until the frontend quits or closes its input.
pub fn run(cli: &Cli) -> Result<()> {
    let mut game = GameSession::new(cli)?;
    let mut appearance = Appearance {
        board: cli.board_theme.unwrap_or_default(),
        pieces: cli.piece_theme.unwrap_or_default(),
    };
    let (sender, receiver) = mpsc::sync_channel(64);
    thread::spawn(move || {
        for line in io::stdin().lock().lines() {
            if sender.send(line).is_err() {
                break;
            }
        }
    });

    let mut output = io::BufWriter::new(io::stdout().lock());
    let mut initial = snapshot(&game.app, cli, appearance, true);
    initial["themes"] = json!(THEMES);
    if cli.graphics != GraphicsMode::Unicode {
        initial["pieceAtlas"] = piece_atlas(appearance.pieces)?;
    }
    send_snapshot(&mut output, &initial)?;
    let mut revision = game.app.position_revision();
    loop {
        let request = match receiver.recv_timeout(Duration::from_millis(25)) {
            Ok(line) => Some(serde_json::from_str::<Request>(&line?)?),
            Err(RecvTimeoutError::Timeout) => None,
            Err(RecvTimeoutError::Disconnected) => break,
        };
        if let Some(Request::StartGame { game: choice }) = request {
            let state = match choice.start(cli) {
                Ok(next) => {
                    game = next;
                    revision = game.app.position_revision();
                    let mut state = snapshot(&game.app, cli, appearance, true);
                    state["startedGame"] = json!(choice);
                    state
                }
                Err(error) => {
                    let mut state = snapshot(&game.app, cli, appearance, false);
                    state["startError"] = json!(error.to_string());
                    state
                }
            };
            send_snapshot(&mut output, &state)?;
            continue;
        }
        if let Some(Request::Appearance { board, pieces }) = request {
            let old_pieces = appearance.pieces;
            appearance.board = board.unwrap_or(appearance.board);
            appearance.pieces = pieces.unwrap_or(appearance.pieces);
            let mut state = snapshot(&game.app, cli, appearance, false);
            if appearance.pieces != old_pieces && cli.graphics != GraphicsMode::Unicode {
                state["pieceAtlas"] = piece_atlas(appearance.pieces)?;
            }
            send_snapshot(&mut output, &state)?;
            continue;
        }
        let (control, changed) = game.advance(request.and_then(Request::command));
        if control == LoopControl::Exit {
            break;
        }
        if changed {
            let next_revision = game.app.position_revision();
            send_snapshot(
                &mut output,
                &snapshot(&game.app, cli, appearance, next_revision != revision),
            )?;
            revision = next_revision;
        }
    }
    Ok(())
}

fn piece_atlas(theme: ThemeId) -> Result<serde_json::Value> {
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::fast());
    encoder.write_all(&press_piece_atlas(theme))?;
    Ok(json!({
        "size": PRESS_TILE_SIZE,
        "data": STANDARD.encode(encoder.finish()?),
    }))
}

fn send_snapshot(output: &mut impl Write, state: &serde_json::Value) -> Result<()> {
    serde_json::to_writer(&mut *output, state)?;
    output.write_all(b"\n")?;
    output.flush()?;
    Ok(())
}
