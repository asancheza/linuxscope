use anyhow::Result;
use clap::{Parser, Subcommand};
use linuxscope::{FD_EXPLANATION, collector, lab, tui, web};
use std::net::SocketAddr;

#[derive(Parser)]
#[command(
    version,
    about = "Linux internals, made visible. Real /proc data; no root required by default."
)]
struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Interactive terminal: arrows/j/k, Enter, Esc, q
    Top,
    /// System and process snapshot (add --pid for descriptor/socket details)
    Snapshot {
        #[arg(long)]
        pid: Option<u32>,
        #[arg(long)]
        json: bool,
    },
    /// Inspect a process and its descriptors
    Process {
        pid: u32,
        #[arg(long)]
        json: bool,
    },
    /// List file descriptors, inode identity, offsets and limits
    Fd {
        pid: u32,
        #[arg(long)]
        json: bool,
    },
    /// Export observed resource relationships as JSON (not inferred OFDs)
    Graph {
        #[arg(long)]
        pid: u32,
    },
    /// Serve the embedded dashboard on loopback only
    Web {
        #[arg(long, default_value = "127.0.0.1:8080")]
        listen: SocketAddr,
    },
    /// Explain an internals concept (available without Linux)
    Explain {
        #[arg(default_value = "fd", value_parser = ["fd", "inode", "ofd"])]
        topic: String,
    },
    /// Bounded educational experiments using only lab-owned resources
    Lab {
        #[command(subcommand)]
        command: LabCommand,
    },
}

#[derive(Subcommand)]
enum LabCommand {
    List,
    Run {
        #[arg(value_parser = ["fd-relations"])]
        name: String,
        /// Keep lab-owned descriptors open for inspection, at most 300 seconds
        #[arg(long, default_value_t = 0, value_parser = clap::value_parser!(u64).range(0..=300))]
        hold: u64,
    },
}

fn main() -> Result<()> {
    match Cli::parse().command.unwrap_or(Command::Top) {
        Command::Top => tui::run(),
        Command::Explain { .. } => {
            println!("{FD_EXPLANATION}");
            Ok(())
        }
        Command::Lab {
            command: LabCommand::List,
        } => {
            println!(
                "fd-relations  open vs dup, fork (Linux), unlink and close; no resource exhaustion"
            );
            Ok(())
        }
        Command::Lab {
            command: LabCommand::Run { hold, .. },
        } => lab::run(hold),
        Command::Web { listen } => web::run(listen),
        Command::Graph { pid } => {
            let state = collector::snapshot(Some(pid))?;
            println!(
                "{}",
                serde_json::to_string_pretty(&state.selected.expect("requested inspection").graph)?
            );
            Ok(())
        }
        Command::Snapshot { pid, json } => show(pid, json),
        Command::Process { pid, json } | Command::Fd { pid, json } => show(Some(pid), json),
    }
}

fn show(pid: Option<u32>, json: bool) -> Result<()> {
    let state = collector::snapshot(pid)?;
    if json {
        println!("{}", serde_json::to_string_pretty(&state)?);
        return Ok(());
    }
    let system = &state.system;
    println!(
        "{} | Linux {} | uptime {:.0}s | load {:.2} {:.2} {:.2}",
        system.hostname.escape_debug(),
        system.kernel.escape_debug(),
        system.uptime_seconds,
        system.load_average[0],
        system.load_average[1],
        system.load_average[2]
    );
    println!(
        "Memory: {:.1} / {:.1} MiB available | {} visible processes",
        system.memory_available_bytes as f64 / 1048576.0,
        system.memory_total_bytes as f64 / 1048576.0,
        state.processes.len()
    );
    if let Some(selected) = &state.selected {
        println!(
            "\nPID {} {} | FD soft limit: {} | executable: {}",
            selected.process.pid,
            selected.process.name.escape_debug(),
            selected.fd_soft_limit.as_deref().unwrap_or("unavailable"),
            selected
                .executable
                .as_deref()
                .unwrap_or("unavailable")
                .escape_debug()
        );
        println!(
            "{:>5} {:<10} {:>12} {:>12} {:>10} TARGET",
            "FD", "TYPE", "INODE", "DEV", "POS"
        );
        for fd in &selected.descriptors {
            println!(
                "{:>5} {:<10} {:>12} {:>12} {:>10} {}{}",
                fd.fd,
                fd.kind,
                optional(fd.inode),
                optional(fd.device),
                optional(fd.position),
                fd.target.escape_debug(),
                if fd.unlinked == Some(true) {
                    " [unlinked]"
                } else {
                    ""
                }
            );
        }
        for socket in &selected.sockets {
            println!(
                "socket FD {} {} {} -> {} {}",
                socket.fd,
                socket.protocol,
                socket.local.escape_debug(),
                socket.remote.escape_debug(),
                socket.state
            );
        }
        println!("\n{}", selected.graph.note);
        for warning in &selected.warnings {
            eprintln!("warning: {}", warning.escape_debug())
        }
    } else {
        println!(
            "\n{:>7} {:>7} {:<6} {:>7} {:>10} NAME",
            "PID", "PPID", "STATE", "FDs", "RSS MiB"
        );
        for process in &state.processes {
            println!(
                "{:>7} {:>7} {:<6} {:>7} {:>10.1} {}",
                process.pid,
                process.parent_pid,
                process.state,
                process
                    .fd_count
                    .map(|n| n.to_string())
                    .unwrap_or("-".into()),
                process.rss_bytes as f64 / 1048576.0,
                process.name.escape_debug()
            );
        }
    }
    for warning in &state.warnings {
        eprintln!("warning: {}", warning.escape_debug())
    }
    Ok(())
}

fn optional(value: Option<u64>) -> String {
    value.map(|v| v.to_string()).unwrap_or("-".into())
}
