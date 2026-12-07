use chess_tui::{cli::Cli, session, terminal};
use clap::Parser;
use color_eyre::eyre::Result;

fn main() -> Result<()> {
    color_eyre::install()?;
    let cli = Cli::parse();
    if cli.stdio {
        session::run(&cli)
    } else {
        terminal::run(cli)
    }
}
