use anyhow::Result;
use clap::{Parser, Subcommand};
use linuxscope::{
    FD_EXPLANATION, binary, collector, cpu, debugger, lab, memory, storage, tui, web,
};
use std::ffi::OsString;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;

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
    /// Sample logical CPU utilization, iowait and steal separately
    Cpu {
        #[arg(long)]
        pid: Option<u32>,
        #[arg(long)]
        json: bool,
        #[arg(long, default_value_t = 250, value_parser = clap::value_parser!(u64).range(50..=2000))]
        interval_ms: u64,
    },
    /// Inspect individual threads, affinity and sampled CPU/context-switch rates
    Threads {
        pid: u32,
        #[arg(long)]
        json: bool,
        #[arg(long, default_value_t = 250, value_parser = clap::value_parser!(u64).range(50..=2000))]
        interval_ms: u64,
    },
    /// Inspect ELF headers, loader segments, sections and declared dependencies without execution
    Binary {
        #[arg(required_unless_present = "pid", conflicts_with = "pid")]
        path: Option<PathBuf>,
        #[arg(long)]
        pid: Option<u32>,
        #[arg(long)]
        json: bool,
    },
    /// Launch your ELF under installed GDB, stopped at the first instruction (Linux/terminal only)
    Debug {
        program: PathBuf,
        #[arg(last = true)]
        args: Vec<OsString>,
    },
    /// Explore kernel memory counters and optional process RSS/PSS/virtual mappings
    Memory {
        #[arg(long)]
        pid: Option<u32>,
        #[arg(long)]
        json: bool,
    },
    /// Filesystem capacity/inodes and sampled block-device I/O (no directory scan)
    Disk {
        #[arg(long)]
        json: bool,
        #[arg(long, default_value_t = 250, value_parser = clap::value_parser!(u64).range(50..=2000))]
        interval_ms: u64,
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
        Command::Cpu {
            pid,
            json,
            interval_ms,
        } => show_cpu(pid, json, interval_ms),
        Command::Threads {
            pid,
            json,
            interval_ms,
        } => show_cpu(Some(pid), json, interval_ms),
        Command::Binary { path, pid, json } => {
            let report = if let Some(pid) = pid {
                binary::inspect_pid(pid)?
            } else {
                binary::inspect(&path.expect("path or PID required by CLI"))?
            };
            if json {
                println!("{}", serde_json::to_string_pretty(&report)?);
            } else {
                println!(
                    "{} | {} {} {} | {} bytes",
                    report.path.escape_debug(),
                    report.class,
                    report.architecture,
                    report.byte_order,
                    report.file_bytes
                );
                println!(
                    "{} | entry {} | interpreter {}",
                    report.elf_type,
                    report.entry,
                    report
                        .interpreter
                        .as_deref()
                        .unwrap_or("(none declared)")
                        .escape_debug()
                );
                println!(
                    "DT_NEEDED: {}",
                    report.needed_libraries.join(", ").escape_debug()
                );
                println!(
                    "\n{:<12} {:<4} {:<18} {:>12} {:>12}",
                    "SEGMENT", "RWX", "VIRTUAL ADDRESS", "FILE BYTES", "MEM BYTES"
                );
                for segment in &report.segments {
                    println!(
                        "{:<12} {:<4} {:<18} {:>12} {:>12}",
                        segment.kind,
                        segment.permissions,
                        segment.virtual_address,
                        segment.file_bytes,
                        segment.memory_bytes
                    );
                }
                println!(
                    "\n{:<24} {:<18} {:<18} {:>12}",
                    "SECTION", "ADDRESS", "OFFSET", "BYTES"
                );
                for section in &report.sections {
                    println!(
                        "{:<24} {:<18} {:<18} {:>12}",
                        section.name.escape_debug(),
                        section.address,
                        section.offset,
                        section.size_bytes
                    );
                }
                println!(
                    "\nSymbol table entries: static {} / dynamic {}",
                    report.static_symbol_entries, report.dynamic_symbol_entries
                );
                println!("{}", report.note);
            }
            Ok(())
        }
        Command::Debug { program, args } => debugger::run(&program, &args),
        Command::Memory { pid, json } => {
            let report = memory::inspect(pid)?;
            if json {
                println!("{}", serde_json::to_string_pretty(&report)?);
            } else {
                for (title, values) in [
                    ("Kernel memory", Some(&report.host_bytes)),
                    ("Process status", report.process_bytes.as_ref()),
                    ("Process smaps rollup", report.rollup_bytes.as_ref()),
                ] {
                    println!("\n{title} (bytes)");
                    if let Some(values) = values {
                        for (name, value) in values {
                            println!("{name:<20} {value:>18}");
                        }
                    } else {
                        println!("Unavailable / no PID selected");
                    }
                }
                println!(
                    "\n{:<18} {:<18} {:<5} {:>12} MAPPING",
                    "START", "END", "PERM", "VIRTUAL BYTES"
                );
                for mapping in report.mappings.iter().flatten() {
                    println!(
                        "{:<18} {:<18} {:<5} {:>12} {} [{}]",
                        mapping.start,
                        mapping.end,
                        mapping.permissions,
                        mapping.size_bytes,
                        mapping.path.escape_debug(),
                        mapping.kind
                    );
                }
                println!("\n{}", report.note);
                for warning in report.warnings {
                    eprintln!("warning: {}", warning.escape_debug());
                }
            }
            Ok(())
        }
        Command::Disk { json, interval_ms } => {
            let report = storage::inspect(Duration::from_millis(interval_ms))?;
            if json {
                println!("{}", serde_json::to_string_pretty(&report)?);
            } else {
                println!("Filesystems: total / available bytes; total / free inodes");
                for mount in &report.mounts {
                    println!(
                        "{} {} [{}] {} / {} bytes; {} / {} inodes{}",
                        mount.mountpoint.escape_debug(),
                        mount.source.escape_debug(),
                        mount.fs_type.escape_debug(),
                        mount.total_bytes.as_deref().unwrap_or("N/A"),
                        mount.available_bytes.as_deref().unwrap_or("N/A"),
                        mount.total_inodes.as_deref().unwrap_or("N/A"),
                        mount.free_inodes.as_deref().unwrap_or("N/A"),
                        if mount.read_only { " [read-only]" } else { "" }
                    );
                    if let Some(note) = &mount.capacity_note {
                        println!("  {}", note.escape_debug());
                    }
                }
                println!(
                    "\n{:<14} {:>9} {:>9} {:>12} {:>12} {:>9} {:>9} {:>9}",
                    "DEVICE",
                    "READ/s",
                    "WRITE/s",
                    "READ B/s",
                    "WRITE B/s",
                    "READ ms",
                    "WRITE ms",
                    "AVG QUEUE"
                );
                for device in &report.devices {
                    println!(
                        "{:<14} {:>9} {:>9} {:>12} {:>12} {:>9} {:>9} {:>9}",
                        device.name.escape_debug(),
                        metric(device.read_iops),
                        metric(device.write_iops),
                        metric(device.read_bytes_per_second),
                        metric(device.write_bytes_per_second),
                        metric(device.mean_read_ms),
                        metric(device.mean_write_ms),
                        metric(device.average_queue)
                    );
                }
                println!("\nSample {:.0}ms. {}", report.interval_ms, report.note);
                for warning in report.warnings {
                    eprintln!("warning: {}", warning.escape_debug());
                }
            }
            Ok(())
        }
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

fn show_cpu(pid: Option<u32>, json: bool, interval_ms: u64) -> Result<()> {
    let report = cpu::sample(pid, Duration::from_millis(interval_ms))?;
    if json {
        println!("{}", serde_json::to_string_pretty(&report)?);
        return Ok(());
    }
    println!(
        "{} logical CPUs | {:.0}ms sample | context switches/s {}",
        report.logical_cpus,
        report.interval_ms,
        metric(report.context_switches_per_second)
    );
    println!(
        "{:<8} {:>8} {:>8} {:>8} {:>8} {:>8}",
        "CPU", "BUSY %", "USER %", "SYS %", "IOWAIT %", "STEAL %"
    );
    for cpu in &report.cpus {
        println!(
            "{:<8} {:>8} {:>8} {:>8} {:>8} {:>8}",
            cpu.name,
            metric(cpu.busy_percent),
            metric(cpu.user_percent),
            metric(cpu.system_percent),
            metric(cpu.iowait_percent),
            metric(cpu.steal_percent)
        );
    }
    if let Some(threads) = &report.threads {
        println!(
            "\n{:>7} {:<16} {:<5} {:>8} {:>8} {:>10} {:>10} {:<12} WAIT",
            "TID", "NAME", "STATE", "CPU %", "LAST CPU", "VOL/s", "INVOL/s", "ALLOWED CPUs"
        );
        for thread in threads {
            println!(
                "{:>7} {:<16} {:<5} {:>8} {:>8} {:>10} {:>10} {:<12} {}",
                thread.tid,
                thread.name.escape_debug(),
                thread.state,
                metric(thread.cpu_percent),
                thread.last_cpu,
                metric(thread.voluntary_switches_per_second),
                metric(thread.involuntary_switches_per_second),
                thread
                    .allowed_cpus
                    .as_deref()
                    .unwrap_or("unknown")
                    .escape_debug(),
                thread
                    .wait_channel
                    .as_deref()
                    .unwrap_or("unknown")
                    .escape_debug()
            );
        }
    }
    println!("\nThread 100% = one logical CPU. R = running OR runnable. Last CPU is not affinity.");
    println!("Busy excludes idle, iowait and steal. iowait is not per-thread I/O time.");
    println!(
        "Allowed CPUs describe affinity/cpuset, not cgroup CPU quota. Wait symbols alone do not prove a bottleneck."
    );
    for warning in &report.warnings {
        eprintln!("warning: {}", warning.escape_debug());
    }
    Ok(())
}

fn metric(value: Option<f64>) -> String {
    value.map(|n| format!("{n:.1}")).unwrap_or("N/A".into())
}

fn optional(value: Option<u64>) -> String {
    value.map(|v| v.to_string()).unwrap_or("-".into())
}
