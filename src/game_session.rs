//! Game lifecycle, UCI search, and managed Maia setup.

use std::{
    hash::{BuildHasher, RandomState},
    io,
    time::{Duration, Instant},
};

use color_eyre::eyre::{Result, WrapErr, bail};

use crate::{
    app::{App, Command, CommandResult, EngineSetupState},
    chess::{ChessMove, Color},
    cli::{Cli, HumanColor},
    engine::{EngineConfig, EngineEvent, SearchLimit, SearchRequest, UciOpponent, UciOption},
    managed_maia::{
        ManagedMaia, ManagedMaiaConfig, ManagedMaiaEvent, ManagedMaiaInstaller, ManagedMaiaPhase,
    },
};

const MAX_ENGINE_EVENTS_PER_POLL: usize = 64;
const MIN_ENGINE_REPLY_MS: u64 = 850;
const ENGINE_REPLY_VARIATION_MS: u64 = 700;

pub(crate) enum LoopControl {
    Continue,
    Exit,
}

/// Lifecycle for local games, engine search, and managed engine setup.
pub(crate) struct GameSession {
    pub app: App,
    engine: Option<EngineSession>,
    managed_maia: Option<ManagedMaiaBootstrap>,
}

impl GameSession {
    pub(crate) fn new(cli: &Cli) -> Result<Self> {
        let mut config = engine_config_from_cli(cli)?;
        let mut managed_maia = cli
            .engine
            .as_deref()
            .is_some_and(|engine| engine.eq_ignore_ascii_case("maia"))
            .then(|| {
                ManagedMaiaBootstrap::new(
                    config
                        .take()
                        .expect("the Maia preset always produces an engine configuration"),
                )
            });
        let mut app = if cli.engine.is_some() {
            App::vs_engine(match cli.human_color {
                HumanColor::White => Color::White,
                HumanColor::Black => Color::Black,
            })
        } else {
            App::new()
        };
        let mut engine = if let Some(bootstrap) = &mut managed_maia {
            bootstrap
                .prepare(&mut app)
                .and_then(|config| spawn_managed_engine(config, &mut app))
        } else {
            config
                .map(|config| EngineSession::spawn(config, &mut app))
                .transpose()
                .wrap_err("failed to start the UCI engine supervisor")?
        };
        if let Some(engine) = &mut engine {
            engine.schedule_if_needed(&mut app);
        }
        Ok(Self {
            app,
            engine,
            managed_maia,
        })
    }

    pub(crate) fn advance(&mut self, command: Option<Command>) -> (LoopControl, bool) {
        let revision_before = self.app.position_revision();
        let mut redraw = command.is_some();
        let result = command.map(|command| self.app.dispatch(command));
        if result == Some(CommandResult::Quit) {
            return (LoopControl::Exit, false);
        }
        if let Some(bootstrap) = &mut self.managed_maia {
            if result == Some(CommandResult::InstallEngineRequested) {
                redraw |= bootstrap.start_install(&mut self.app);
            }
            let update = bootstrap.poll(&mut self.app);
            redraw |= update.redraw;
            if let Some(config) = update.engine_config {
                self.engine = spawn_managed_engine(config, &mut self.app);
                redraw = true;
                if let Some(engine) = &mut self.engine {
                    engine.schedule_if_needed(&mut self.app);
                }
            }
        }
        if let Some(engine) = &mut self.engine {
            if self.app.position_revision() != revision_before {
                let reset_position = self.app.game().history().is_empty();
                redraw |= engine.position_changed(&mut self.app, reset_position);
            }
            redraw |= engine.poll(&mut self.app);
        }
        (LoopControl::Continue, redraw)
    }
}

struct ManagedMaiaBootstrap {
    engine_template: EngineConfig,
    config: Option<ManagedMaiaConfig>,
    config_error: Option<String>,
    installer: Option<ManagedMaiaInstaller>,
}

impl ManagedMaiaBootstrap {
    fn new(engine_template: EngineConfig) -> Self {
        match ManagedMaiaConfig::from_environment() {
            Ok(config) => Self::with_config(engine_template, config),
            Err(error) => Self {
                engine_template,
                config: None,
                config_error: Some(concise_setup_error(&error.to_string())),
                installer: None,
            },
        }
    }

    fn with_config(engine_template: EngineConfig, config: ManagedMaiaConfig) -> Self {
        Self {
            engine_template,
            config: Some(config),
            config_error: None,
            installer: None,
        }
    }

    fn prepare(&mut self, app: &mut App) -> Option<EngineConfig> {
        let Some(config) = &self.config else {
            self.show_configuration_error(app);
            return None;
        };
        match config.discover() {
            Ok(Some(installed)) => self.configure_engine(installed, app),
            Ok(None) => {
                app.set_engine_setup_state(EngineSetupState::InstallPrompt);
                None
            }
            Err(error) => {
                app.set_engine_setup_state(EngineSetupState::Failed {
                    message: concise_setup_error(&format!(
                        "Could not inspect the managed Maia installation: {error}"
                    )),
                });
                None
            }
        }
    }

    fn start_install(&mut self, app: &mut App) -> bool {
        if self.installer.is_some() {
            return false;
        }
        if self.config.is_none() {
            match ManagedMaiaConfig::from_environment() {
                Ok(config) => {
                    self.config = Some(config);
                    self.config_error = None;
                }
                Err(error) => {
                    self.config_error = Some(concise_setup_error(&error.to_string()));
                    self.show_configuration_error(app);
                    return true;
                }
            }
        }
        let config = self
            .config
            .as_ref()
            .expect("configuration was resolved above")
            .clone();
        match ManagedMaiaInstaller::start_with_config(config) {
            Ok(installer) => {
                self.installer = Some(installer);
                app.set_engine_setup_state(EngineSetupState::Installing {
                    step: ManagedMaiaPhase::Preparing.message().to_owned(),
                });
            }
            Err(error) => {
                app.set_engine_setup_state(EngineSetupState::Failed {
                    message: concise_setup_error(&format!(
                        "Could not start the Maia installer: {error}"
                    )),
                });
            }
        }
        true
    }

    fn poll(&mut self, app: &mut App) -> ManagedMaiaUpdate {
        let Some(installer) = &self.installer else {
            return ManagedMaiaUpdate::default();
        };
        let mut update = ManagedMaiaUpdate::default();
        let mut terminal_event = false;
        let mut ready = None;

        for _ in 0..16 {
            match installer.try_recv() {
                Ok(ManagedMaiaEvent::Progress(phase)) => {
                    app.set_engine_setup_state(EngineSetupState::Installing {
                        step: phase.message().to_owned(),
                    });
                    update.redraw = true;
                }
                Ok(ManagedMaiaEvent::Ready(installed)) => {
                    ready = Some(installed);
                    terminal_event = true;
                    break;
                }
                Ok(ManagedMaiaEvent::Failed { message }) => {
                    app.set_engine_setup_state(EngineSetupState::Failed {
                        message: concise_setup_error(&message),
                    });
                    update.redraw = true;
                    terminal_event = true;
                    break;
                }
                Ok(ManagedMaiaEvent::Cancelled) => {
                    app.set_engine_setup_state(EngineSetupState::Failed {
                        message: "Setup was cancelled. Press Enter to retry.".to_owned(),
                    });
                    update.redraw = true;
                    terminal_event = true;
                    break;
                }
                Err(std::sync::mpsc::TryRecvError::Empty) => break,
                Err(std::sync::mpsc::TryRecvError::Disconnected) => {
                    app.set_engine_setup_state(EngineSetupState::Failed {
                        message: "The Maia installer stopped unexpectedly. Press Enter to retry."
                            .to_owned(),
                    });
                    update.redraw = true;
                    terminal_event = true;
                    break;
                }
            }
        }

        if terminal_event {
            self.installer.take();
        }
        if let Some(installed) = ready {
            update.engine_config = self.configure_engine(installed, app);
            update.redraw = true;
        }
        update
    }

    fn configure_engine(&self, installed: ManagedMaia, app: &mut App) -> Option<EngineConfig> {
        match managed_engine_config(&self.engine_template, &installed) {
            Ok(config) => Some(config),
            Err(message) => {
                app.set_engine_setup_state(EngineSetupState::Failed {
                    message: concise_setup_error(&message),
                });
                None
            }
        }
    }

    fn show_configuration_error(&self, app: &mut App) {
        let detail = self
            .config_error
            .as_deref()
            .unwrap_or("the managed data directory is unavailable");
        app.set_engine_setup_state(EngineSetupState::Failed {
            message: concise_setup_error(&format!("Could not configure Maia setup: {detail}")),
        });
    }
}

#[derive(Default)]
struct ManagedMaiaUpdate {
    redraw: bool,
    engine_config: Option<EngineConfig>,
}

fn managed_engine_config(
    template: &EngineConfig,
    installed: &ManagedMaia,
) -> std::result::Result<EngineConfig, String> {
    const PRESET_ARGUMENTS: [&str; 3] = ["--model", "maia3-5m", "--use-uci-history"];

    let mut config = template.clone();
    let has_expected_preset = config
        .args
        .get(..PRESET_ARGUMENTS.len())
        .is_some_and(|arguments| arguments.iter().map(String::as_str).eq(PRESET_ARGUMENTS));
    if !has_expected_preset {
        return Err("The internal Maia engine preset is incomplete.".to_owned());
    }
    let custom_arguments = config.args.split_off(PRESET_ARGUMENTS.len());
    config.command = installed
        .command()
        .to_str()
        .ok_or_else(|| "The managed Maia path is not valid UTF-8.".to_owned())?
        .to_owned();
    config.args = installed
        .args()
        .into_iter()
        .map(|argument| {
            argument
                .into_string()
                .map_err(|_| "The managed Maia cache path is not valid UTF-8.".to_owned())
        })
        .collect::<std::result::Result<Vec<_>, _>>()?;
    config.args.extend(custom_arguments);
    config.environment = installed.environment().to_vec();
    Ok(config)
}

fn spawn_managed_engine(config: EngineConfig, app: &mut App) -> Option<EngineSession> {
    match EngineSession::spawn(config, app) {
        Ok(engine) => {
            app.clear_engine_setup_state();
            Some(engine)
        }
        Err(error) => {
            app.set_engine_setup_state(EngineSetupState::Failed {
                message: concise_setup_error(&format!(
                    "Maia is installed but could not start: {error}"
                )),
            });
            None
        }
    }
}

fn concise_setup_error(message: &str) -> String {
    const MAX_CHARACTERS: usize = 180;
    const HEAD_CHARACTERS: usize = 105;
    const TAIL_CHARACTERS: usize = 65;

    let flattened = message.split_whitespace().collect::<Vec<_>>().join(" ");
    if flattened.chars().count() <= MAX_CHARACTERS {
        return flattened;
    }
    let head = flattened.chars().take(HEAD_CHARACTERS).collect::<String>();
    let tail = flattened
        .chars()
        .rev()
        .take(TAIL_CHARACTERS)
        .collect::<String>()
        .chars()
        .rev()
        .collect::<String>();
    format!("{head} ... {tail}")
}

#[derive(Debug)]
struct PendingEngineSearch {
    id: u64,
    position_revision: u64,
    fen: String,
    reply_at: Instant,
    best_move: Option<ChessMove>,
}

impl PendingEngineSearch {
    fn still_matches(&self, app: &App) -> bool {
        self.position_revision == app.position_revision()
            && self.fen == app.game().fen()
            && app.is_engine_turn()
    }

    fn take_reply(search: &mut Option<Self>, app: &App, now: Instant) -> Option<ChessMove> {
        search
            .take_if(|pending| pending.best_move.is_some() && now >= pending.reply_at)
            .filter(|pending| pending.still_matches(app))
            .and_then(|pending| pending.best_move)
    }
}

struct EngineSession {
    opponent: UciOpponent,
    pending: Option<PendingEngineSearch>,
    next_search_id: u64,
    reply_timing: RandomState,
    failed: bool,
}

impl EngineSession {
    fn spawn(config: EngineConfig, app: &mut App) -> io::Result<Self> {
        app.set_engine_name(config.display_name.clone());
        app.set_engine_status(format!("Starting {}", config.display_name));
        Ok(Self {
            opponent: UciOpponent::spawn(config)?,
            pending: None,
            next_search_id: 0,
            reply_timing: RandomState::new(),
            failed: false,
        })
    }

    fn poll(&mut self, app: &mut App) -> bool {
        if self.failed {
            return false;
        }
        let mut changed = false;
        for _ in 0..MAX_ENGINE_EVENTS_PER_POLL {
            let event = match self.opponent.try_recv() {
                Ok(event) => event,
                Err(std::sync::mpsc::TryRecvError::Empty) => break,
                Err(std::sync::mpsc::TryRecvError::Disconnected) => {
                    self.fail(app, "Engine supervisor disconnected".to_owned());
                    return true;
                }
            };
            changed = true;
            match event {
                EngineEvent::Starting => {
                    let name = app.engine_name().unwrap_or("Engine");
                    app.set_engine_status(format!("Starting {name}"));
                }
                EngineEvent::Ready { name } => {
                    app.set_engine_name(name);
                    if app.is_human_turn() {
                        app.set_engine_status("Your move");
                    }
                }
                EngineEvent::Thinking { search_id } => {
                    if self
                        .pending
                        .as_ref()
                        .is_some_and(|pending| pending.id == search_id)
                    {
                        let name = app.engine_name().unwrap_or("Engine");
                        app.set_engine_status(format!("{name} is thinking"));
                    }
                }
                EngineEvent::BestMove {
                    search_id,
                    best_move,
                } => {
                    let Some(pending) = self
                        .pending
                        .as_mut()
                        .filter(|pending| pending.id == search_id)
                    else {
                        continue;
                    };
                    if !pending.still_matches(app) {
                        self.pending = None;
                        continue;
                    }
                    match best_move {
                        Some(mv) => pending.best_move = Some(mv),
                        None => self.fail(
                            app,
                            "Engine returned no move in a playable position".to_owned(),
                        ),
                    }
                }
                EngineEvent::ProtocolError { message } | EngineEvent::Failed { message } => {
                    self.pending = None;
                    self.fail(app, message);
                    break;
                }
            }
        }
        if !self.failed
            && let Some(mv) =
                PendingEngineSearch::take_reply(&mut self.pending, app, Instant::now())
        {
            changed = true;
            if let Err(error) = app.apply_engine_move(mv) {
                self.fail(app, format!("Engine move {mv} was rejected: {error}"));
            }
        }
        changed |= self.schedule_if_needed(app);
        changed
    }

    fn position_changed(&mut self, app: &mut App, reset_position: bool) -> bool {
        if self
            .pending
            .take()
            .is_some_and(|pending| pending.best_move.is_none())
            && self.opponent.cancel().is_err()
        {
            self.fail(app, "Engine supervisor disconnected".to_owned());
            return true;
        }
        if reset_position && self.opponent.new_game().is_err() {
            self.fail(app, "Engine supervisor disconnected".to_owned());
            return true;
        }
        self.schedule_if_needed(app)
    }

    fn schedule_if_needed(&mut self, app: &mut App) -> bool {
        if self.failed || self.pending.is_some() || !app.is_engine_turn() {
            return false;
        }
        self.next_search_id = self.next_search_id.wrapping_add(1);
        let request = SearchRequest {
            id: self.next_search_id,
            initial_fen: app.game().initial_fen(),
            moves: app
                .game()
                .history()
                .iter()
                .map(|record| record.mv)
                .collect(),
        };
        let fen = app.game().fen();
        let variation =
            self.reply_timing.hash_one((&fen, request.id)) % (ENGINE_REPLY_VARIATION_MS + 1);
        let pending = PendingEngineSearch {
            id: request.id,
            position_revision: app.position_revision(),
            fen,
            // Start the pause alongside search so a slow search adds no extra wait.
            reply_at: Instant::now() + Duration::from_millis(MIN_ENGINE_REPLY_MS + variation),
            best_move: None,
        };
        if self.opponent.search(request).is_err() {
            self.fail(app, "Engine supervisor disconnected".to_owned());
            return true;
        }
        self.pending = Some(pending);
        let name = app.engine_name().unwrap_or("Engine");
        app.set_engine_status(format!("{name} is thinking"));
        true
    }

    fn fail(&mut self, app: &mut App, message: String) {
        self.failed = true;
        self.pending = None;
        app.set_engine_failure(format!("Engine failed: {message}"));
    }
}

fn engine_config_from_cli(cli: &Cli) -> Result<Option<EngineConfig>> {
    let Some(requested) = cli.engine.as_deref() else {
        return Ok(None);
    };
    let maia_preset = requested.eq_ignore_ascii_case("maia");
    if !maia_preset
        && (cli.engine_elo.is_some()
            || cli.engine_temperature.is_some()
            || cli.engine_top_p.is_some())
    {
        bail!(
            "--engine-elo, --engine-temperature, and --engine-top-p are only valid with --engine maia; use --engine-option for other UCI engines"
        );
    }
    let mut config = EngineConfig::new(if maia_preset { "maia3-uci" } else { requested });
    if maia_preset {
        let elo = cli.engine_elo.unwrap_or(1500);
        let temperature = cli.engine_temperature.unwrap_or(1.0);
        let top_p = cli.engine_top_p.unwrap_or(1.0);
        config.display_name = format!("Maia-3 5M · {elo} Elo");
        config.args.extend([
            "--model".to_owned(),
            "maia3-5m".to_owned(),
            "--use-uci-history".to_owned(),
        ]);
        config.options.extend([
            UciOption::new("Elo", elo.to_string()),
            UciOption::new("Temperature", temperature.to_string()),
            UciOption::new("TopP", top_p.to_string()),
        ]);
        config.search_limit = SearchLimit::Nodes(1);
    }
    config.args.extend(cli.engine_args.iter().cloned());
    config.options.extend(
        cli.engine_options
            .iter()
            .map(|option| UciOption::new(option.name.clone(), option.value.clone())),
    );
    if let Some(nodes) = cli.engine_nodes {
        config.search_limit = SearchLimit::Nodes(nodes);
    } else if let Some(milliseconds) = cli.engine_movetime_ms {
        config.search_limit = SearchLimit::MoveTime(Duration::from_millis(milliseconds));
    }
    Ok(Some(config))
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    use std::fs;

    use clap::Parser as _;

    use super::*;

    #[cfg(unix)]
    fn write_test_executable(path: &std::path::Path, contents: &str) {
        use std::os::unix::fs::PermissionsExt as _;

        fs::write(path, contents).unwrap();
        fs::set_permissions(path, fs::Permissions::from_mode(0o755)).unwrap();
    }

    #[test]
    fn maia_cli_preset_builds_the_human_history_uci_configuration() {
        let cli = Cli::try_parse_from([
            "chess-tui",
            "--engine",
            "maia",
            "--engine-elo",
            "1725",
            "--engine-temperature",
            "0.7",
        ])
        .unwrap();
        let config = engine_config_from_cli(&cli).unwrap().unwrap();

        assert_eq!(config.command, "maia3-uci");
        assert_eq!(config.args, ["--model", "maia3-5m", "--use-uci-history"]);
        assert_eq!(config.search_limit, SearchLimit::Nodes(1));
        assert!(config.options.contains(&UciOption::new("Elo", "1725")));
        assert!(
            config
                .options
                .contains(&UciOption::new("Temperature", "0.7"))
        );
    }

    #[cfg(unix)]
    #[test]
    fn managed_maia_bootstrap_installs_then_preserves_preset_and_custom_arguments() {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "chess-terminal-maia-bootstrap-{}-{unique}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        let fake_uv = root.join("fake-uv");
        write_test_executable(
            &fake_uv,
            r#"#!/bin/sh
set -eu
if [ "$1" = "venv" ]; then
  venv="$4"
  mkdir -p "$venv/bin"
  printf '#!/bin/sh\nexit 0\n' > "$venv/bin/maia3-cache"
  printf '#!/bin/sh\nexit 0\n' > "$venv/bin/maia3-uci"
  chmod +x "$venv/bin/maia3-cache" "$venv/bin/maia3-uci"
fi
"#,
        );

        let cli = Cli::try_parse_from([
            "chess-tui",
            "--engine",
            "maia",
            "--engine-arg=--device",
            "--engine-arg=cpu",
        ])
        .unwrap();
        let template = engine_config_from_cli(&cli).unwrap().unwrap();
        let managed_config = ManagedMaiaConfig::in_data_root(&root).with_uv_program(fake_uv);
        let mut bootstrap = ManagedMaiaBootstrap::with_config(template, managed_config.clone());
        let mut app = App::vs_engine(Color::White);

        assert!(bootstrap.prepare(&mut app).is_none());
        assert_eq!(
            app.engine_setup_state(),
            Some(&EngineSetupState::InstallPrompt)
        );
        assert!(bootstrap.start_install(&mut app));

        let deadline = Instant::now() + Duration::from_secs(5);
        let configured = loop {
            let update = bootstrap.poll(&mut app);
            if let Some(config) = update.engine_config {
                break config;
            }
            assert!(
                !matches!(
                    app.engine_setup_state(),
                    Some(EngineSetupState::Failed { .. })
                ),
                "managed setup failed: {:?}",
                app.engine_setup_state()
            );
            assert!(Instant::now() < deadline, "managed setup timed out");
            std::thread::sleep(Duration::from_millis(10));
        };

        assert!(
            configured
                .command
                .starts_with(root.to_string_lossy().as_ref())
        );
        assert_eq!(
            configured
                .args
                .iter()
                .filter(|argument| argument.as_str() == "--use-uci-history")
                .count(),
            1
        );
        assert!(
            configured
                .args
                .windows(2)
                .any(|arguments| { arguments[0] == "--model" && arguments[1] == "maia3-5m" })
        );
        assert!(configured.args.contains(&"--local-files-only".to_owned()));
        assert!(
            configured
                .args
                .ends_with(&["--device".to_owned(), "cpu".to_owned()])
        );
        let huggingface_home = configured
            .environment
            .iter()
            .find(|(name, _)| name == "HF_HOME")
            .map(|(_, value)| value)
            .expect("managed engine should receive its private cache");
        assert!(std::path::Path::new(huggingface_home).starts_with(&root));
        assert!(managed_config.discover().unwrap().is_some());

        drop(bootstrap);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn maia_sampling_flags_are_rejected_for_other_engines() {
        let cli = Cli::try_parse_from([
            "chess-tui",
            "--engine",
            "stockfish",
            "--engine-temperature",
            "0.7",
        ])
        .unwrap();

        let error = engine_config_from_cli(&cli).unwrap_err();
        assert!(error.to_string().contains("only valid with --engine maia"));
    }

    #[test]
    fn engine_replies_wait_until_their_deadline_and_are_discarded_after_undo() {
        let mut app = App::vs_engine(Color::White);
        app.dispatch(Command::ActivateSquare(crate::chess::Square::E2));
        app.dispatch(Command::ActivateSquare(crate::chess::Square::E4));
        let now = Instant::now();
        let reply_at = now + Duration::from_millis(1000);
        let reply = "e7e5".parse().unwrap();
        let search = || PendingEngineSearch {
            id: 4,
            position_revision: app.position_revision(),
            fen: app.game().fen(),
            reply_at,
            best_move: Some(reply),
        };
        let mut ready = Some(search());
        let mut stale = Some(search());
        assert_eq!(PendingEngineSearch::take_reply(&mut ready, &app, now), None);
        assert_eq!(
            PendingEngineSearch::take_reply(&mut ready, &app, reply_at),
            Some(reply)
        );
        assert!(ready.is_none());
        app.dispatch(Command::Undo);
        assert_eq!(
            PendingEngineSearch::take_reply(&mut stale, &app, reply_at),
            None
        );
        assert!(stale.is_none());
    }
}
