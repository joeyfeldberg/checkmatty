use std::process::ExitCode;

use chess_tui::{cli::Cli, session};
use clap::Parser;
use color_eyre::eyre::Result;

fn main() -> Result<ExitCode> {
    let cli = Cli::parse();
    if !cli.stdio {
        eprintln!("Start Checkmatty with `npm start`.");
        return Ok(ExitCode::FAILURE);
    }
    color_eyre::install()?;
    session::run(&cli)?;
    Ok(ExitCode::SUCCESS)
}
