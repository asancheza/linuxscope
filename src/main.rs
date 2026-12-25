use anyhow::Result;
use clap::{Parser, Subcommand};
use linuxscope::{
    FD_EXPLANATION, binary, boot, collector, cpu, debugger, health, kernel_types, lab, memory,
    resolver, storage, tracing, traffic, tui, web,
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
    /// Bounded read-only warning evidence and coverage; no automatic repairs or tracing
    Health {
        #[arg(long)]
        pid: Option<u32>,
        #[arg(long)]
        json: bool,
        #[arg(long, default_value_t = 200, value_parser = clap::value_parser!(u64).range(50..=2000))]
        interval_ms: u64,
    },
    /// List the shared educational concepts and guided cases (works without Linux)
    Concepts {
        #[arg(long)]
        json: bool,
    },
    /// Read guided troubleshooting cases, optionally selected by case or concept ID
    Cases {
        topic: Option<String>,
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
    /// Inspect one kernel struct/union layout with installed pahole, never live object values
    KernelType {
        name: String,
        #[arg(long)]
        source: Option<PathBuf>,
        #[arg(long, value_enum, default_value_t = kernel_types::DebugFormat::Btf)]
        format: kernel_types::DebugFormat,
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
        #[arg(long, default_value_t = 250, value_parser = clap::value_parser!(u64).range(50..=2000))]
        interval_ms: u64,
    },
    /// Capture bounded actual packets correlated to a PID's initial sockets (Linux/CAP_NET_RAW)
    Capture {
        pid: u32,
        #[arg(long, conflicts_with = "namespace_endpoint_ip")]
        socket_inode: Option<String>,
        /// Explicit broader scope: ANY process using this namespace endpoint, not PID ownership
        #[arg(long, requires = "endpoint_port")]
        namespace_endpoint_ip: Option<std::net::IpAddr>,
        #[arg(long, requires = "namespace_endpoint_ip", value_parser = clap::value_parser!(u16).range(1..))]
        endpoint_port: Option<u16>,
        #[arg(long, default_value = "both", value_parser = ["tcp", "udp", "both"])]
        endpoint_protocol: String,
        #[arg(long, default_value_t = 5000, value_parser = clap::value_parser!(u64).range(100..=30000))]
        duration_ms: u64,
        /// Write actual captured bytes after stopping; existing output is never overwritten
        #[arg(long)]
        pcap: Option<PathBuf>,
    },
    /// Attach installed strace or perf stat to initially observed selected threads, bounded
    Trace {
        pid: u32,
        #[arg(long, value_parser = ["strace", "perf-stat"], default_value = "strace")]
        backend: String,
        #[arg(long, value_delimiter = ',')]
        tids: Vec<u32>,
        #[arg(long, default_value_t = 2000, value_parser = clap::value_parser!(u64).range(100..=30000))]
        duration_ms: u64,
    },
    /// Browse/measure metadata beneath an explicit root without following symlinks
    Files {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(default_value = ".")]
        path: PathBuf,
        /// Explicit bounded recursive metadata scan instead of directory listing
        #[arg(long)]
        scan: bool,
    },
    /// Sample a selected process's I/O and inspect its open-deleted descriptors
    Io {
        pid: u32,
        #[arg(long, default_value_t = 250, value_parser = clap::value_parser!(u64).range(50..=2000))]
        interval_ms: u64,
    },
    /// Read current-boot evidence and optional systemd service details; not a GRUB trace
    Boot {
        #[arg(long)]
        unit: Option<String>,
    },
    /// Read selected-process NSS/hosts/resolv.conf configuration, never issue DNS queries
    Resolver { pid: u32 },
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
        #[arg(long, default_value = ".")]
        storage_root: PathBuf,
        /// Permit explicit bounded capture POSTs; still requires CAP_NET_RAW
        #[arg(long)]
        enable_capture: bool,
        /// Permit explicit bounded strace/perf attachment POSTs
        #[arg(long)]
        enable_tracing: bool,
        /// Permit a real local shell after explicit browser capability authentication
        #[arg(long)]
        enable_terminal: bool,
        /// Absolute local shell executable; no elevation or selected-process namespace entry
        #[arg(long, default_value = "/bin/sh")]
        terminal_shell: PathBuf,
        /// Initial shell directory (default: server working directory)
        #[arg(long)]
        terminal_cwd: Option<PathBuf>,
        /// Trusted BTF/DWARF source; HTTP never accepts file paths (default: running-kernel BTF)
        #[arg(long)]
        kernel_types_source: Option<PathBuf>,
        #[arg(long, value_enum, default_value_t = kernel_types::DebugFormat::Btf)]
        kernel_types_format: kernel_types::DebugFormat,
    },
    /// Explain an internals concept (available without Linux)
    Explain {
        #[arg(default_value = "fd")]
        topic: String,
        #[arg(long)]
        json: bool,
    },
    /// Bounded educational experiments using only lab-owned resources
    Lab {
        #[command(subcommand)]
        command: LabCommand,
    },
    /// Run a fixed educational experiment in a disposable, resource-limited Docker container
    LabContainer {
        #[arg(value_parser = ["fd-exhaustion", "zombies", "deleted-open", "cpu-throttling"])]
        family: String,
        #[arg(long)]
        allow_container: bool,
        #[arg(long, default_value_t = 5, value_parser = clap::value_parser!(u64).range(0..=20))]
        hold: u64,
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

fn wait_or_interrupt(duration_ms: u64, start: impl FnOnce() -> Result<()>) -> Result<()> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?
        .block_on(async {
            #[cfg(unix)]
            let mut interrupt =
                tokio::signal::unix::signal(tokio::signal::unix::SignalKind::interrupt())?;
            start()?;
            #[cfg(unix)]
            {
                if matches!(
                    tokio::time::timeout(Duration::from_millis(duration_ms), interrupt.recv())
                        .await,
                    Ok(None)
                ) {
                    anyhow::bail!("interrupt signal stream closed");
                }
                Ok(())
            }
            #[cfg(not(unix))]
            match tokio::time::timeout(Duration::from_millis(duration_ms), tokio::signal::ctrl_c())
                .await
            {
                Ok(result) => result.map_err(Into::into),
                Err(_) => Ok(()),
            }
        })
}

fn main() -> Result<()> {
    match Cli::parse().command.unwrap_or(Command::Top) {
        Command::Top => tui::run(),
        Command::Health {
            pid,
            json,
            interval_ms,
        } => {
            let report = health::inspect(
                health::HealthOptions {
                    pid,
                    interval: Duration::from_millis(interval_ms),
                },
                None,
            )?;
            if json {
                println!("{}", serde_json::to_string_pretty(&report)?);
            } else {
                println!(
                    "Health evidence at {} UNIX ms | {:.0} ms window",
                    report.captured_unix_ms, report.interval_ms
                );
                println!(
                    "{} findings. No findings does NOT establish system health.",
                    report.findings.len()
                );
                if let Some(target) = &report.target {
                    println!(
                        "Selected PID {} / start {}",
                        target.pid,
                        target.start_ticks.escape_debug()
                    );
                    println!(
                        "PID namespace {} / network namespace {}",
                        target
                            .pid_namespace
                            .as_deref()
                            .unwrap_or("unknown")
                            .escape_debug(),
                        target
                            .network_namespace
                            .as_deref()
                            .unwrap_or("unknown")
                            .escape_debug()
                    );
                }
                for finding in &report.findings {
                    println!(
                        "\n{} | {} | concept {}",
                        serde_json::to_string(&finding.severity)?,
                        finding.title.escape_debug(),
                        finding.concept_id
                    );
                    println!("Meaning: {}", finding.interpretation.escape_debug());
                    println!("Evidence: {}", serde_json::to_string(&finding.evidence)?);
                    for (label, values) in [
                        ("Possible explanation (not proven)", &finding.hypotheses),
                        ("Does not prove / missing", &finding.limitations),
                        ("Safe check", &finding.next_steps),
                        ("Do not", &finding.do_not),
                    ] {
                        for value in values {
                            println!("{label}: {}", value.escape_debug());
                        }
                    }
                }
                println!("\nCoverage (observed is not a universal health verdict):");
                for item in &report.coverage {
                    println!(
                        "{} | {} | {} | {}",
                        item.concept_id,
                        serde_json::to_string(&item.status)?,
                        item.scope.escape_debug(),
                        item.detail.escape_debug()
                    );
                }
                println!(
                    "\nAll observations: {}",
                    serde_json::to_string(&report.observations)?
                );
                for limitation in &report.limitations {
                    println!("Limitation: {}", limitation.escape_debug());
                }
                println!(
                    "\nRead-only guidance: linuxscope explain <concept-id>; linuxscope cases <concept-id>"
                );
            }
            Ok(())
        }
        Command::Concepts { json } => {
            if json {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&serde_json::json!({
                        "schema_version": 1, "concepts": health::concepts(), "cases": health::cases()
                    }))?
                );
            } else {
                for concept in health::concepts() {
                    println!("{:<16} {}", concept.id, concept.title);
                }
                println!("\nlinuxscope explain <id> | linuxscope cases <id>");
            }
            Ok(())
        }
        Command::Explain { topic, json } => {
            if ["fd", "inode", "ofd"].contains(&topic.as_str()) {
                if json {
                    println!("{}", serde_json::json!({ "text": FD_EXPLANATION }));
                } else {
                    println!("{FD_EXPLANATION}");
                }
            } else {
                let concept = health::concepts()
                    .into_iter()
                    .find(|entry| entry.id == topic)
                    .ok_or_else(|| {
                        anyhow::anyhow!(
                            "unknown concept {topic:?}; list IDs with linuxscope concepts"
                        )
                    })?;
                if json {
                    println!("{}", serde_json::to_string_pretty(&concept)?);
                } else {
                    println!("{}\n\n{}", concept.title, concept.explanation);
                    for value in concept.pitfalls {
                        println!("Does NOT prove: {value}");
                    }
                    for value in concept.safe_checks {
                        println!("Safe check: {value}");
                    }
                    println!("\nGuided investigation: linuxscope cases {}", concept.id);
                }
            }
            Ok(())
        }
        Command::Cases { topic, json } => {
            let cases: Vec<_> = health::cases()
                .into_iter()
                .filter(|entry| {
                    topic
                        .as_ref()
                        .is_none_or(|id| &entry.id == id || &entry.concept_id == id)
                })
                .collect();
            if cases.is_empty() {
                anyhow::bail!("unknown case or concept; list IDs with linuxscope concepts");
            }
            if json {
                println!("{}", serde_json::to_string_pretty(&cases)?);
            } else {
                println!("STATIC GUIDED CASES | not live incidents; no commands are executed");
                for case in cases {
                    println!(
                        "\n{} | {}\nSymptom: {}\nConcept: {}",
                        case.id, case.concept_id, case.symptom, case.interpretation
                    );
                    for value in case.evidence {
                        println!("Evidence needed: {value}");
                    }
                    for value in case.safe_checks {
                        println!("Safe check: {value}");
                    }
                    for value in case.do_not {
                        println!("Do not: {value}");
                    }
                }
            }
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
        Command::LabContainer {
            family,
            allow_container,
            hold,
        } => lab::run_container(&family, hold, allow_container),
        Command::Web {
            listen,
            storage_root,
            enable_capture,
            enable_tracing,
            enable_terminal,
            terminal_shell,
            terminal_cwd,
            kernel_types_source,
            kernel_types_format,
        } => web::run(web::WebOptions {
            listen,
            storage_root,
            enable_capture,
            enable_tracing,
            enable_terminal,
            terminal_shell,
            terminal_cwd,
            kernel_types_source,
            kernel_types_format,
        }),
        Command::KernelType {
            name,
            source,
            format,
            json,
        } => {
            let report =
                kernel_types::Inspector::new(kernel_types::Source::configured(source, format)?)
                    .inspect(&name)?;
            if json {
                println!("{}", serde_json::to_string_pretty(&report)?);
            } else {
                println!(
                    "TYPE LAYOUT ONLY / {} / pahole {}",
                    name,
                    report.tool_version.escape_debug()
                );
                println!(
                    "Source: {} ({:?})",
                    report.source.path.escape_debug(),
                    report.source.format
                );
                println!("{}", report.source.relationship_to_running_kernel);
                for line in report.command.stdout.lines() {
                    println!("{}", line.replace('\t', "    ").escape_debug());
                }
                for note in report.warnings.iter().chain(&report.limitations) {
                    println!("Note: {}", note.escape_debug());
                }
            }
            Ok(())
        }
        Command::Capture {
            pid,
            socket_inode,
            namespace_endpoint_ip,
            endpoint_port,
            endpoint_protocol,
            duration_ms,
            pcap,
        } => {
            let manager = traffic::CaptureManager::new();
            if namespace_endpoint_ip.is_some() {
                eprintln!(
                    "Explicit NAMESPACE ENDPOINT scope: traffic may belong to ANY process. Selected PID provides namespace/lifetime context only, not ownership."
                );
            }
            wait_or_interrupt(duration_ms, || {
                manager
                    .start(traffic::CaptureOptions {
                        pid,
                        socket_inode,
                        endpoint: namespace_endpoint_ip.map(|address| traffic::CaptureEndpoint {
                            address: address.to_string(),
                            port: endpoint_port.expect("required by CLI"),
                            protocol: match endpoint_protocol.as_str() {
                                "tcp" => traffic::CaptureProtocol::Tcp,
                                "udp" => traffic::CaptureProtocol::Udp,
                                _ => traffic::CaptureProtocol::Both,
                            },
                        }),
                        duration_ms,
                        ..Default::default()
                    })
                    .map(|_| ())
            })?;
            let report = manager.stop()?;
            if let Some(path) = pcap {
                use std::io::Write;
                let mut options = std::fs::OpenOptions::new();
                options.write(true).create_new(true);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::OpenOptionsExt;
                    options.mode(0o600);
                }
                let mut file = options.open(path)?;
                file.write_all(&manager.pcap()?)?;
            }
            println!("{}", serde_json::to_string_pretty(&report)?);
            if report.error.is_some() {
                anyhow::bail!("capture failed; see report");
            }
            Ok(())
        }
        Command::Trace {
            pid,
            backend,
            tids,
            duration_ms,
        } => {
            let manager = tracing::TraceManager::new();
            let mut options = tracing::TraceOptions::for_pid(pid);
            options.backend = if backend == "strace" {
                tracing::TraceBackend::Strace
            } else {
                tracing::TraceBackend::PerfStat
            };
            options.duration_ms = duration_ms;
            options.tids = tids;
            wait_or_interrupt(duration_ms, || manager.start(options).map(|_| ()))?;
            let report = manager.stop()?;
            println!("{}", serde_json::to_string_pretty(&report)?);
            if matches!(report.state, tracing::TraceState::Failed) {
                anyhow::bail!("trace failed; see diagnostics");
            }
            Ok(())
        }
        Command::Files { root, path, scan } => {
            let explorer = storage::FilesystemExplorer::new(root.canonicalize()?)?;
            let report = if scan {
                serde_json::to_value(explorer.scan(&path, storage::ScanLimits::default())?)?
            } else {
                serde_json::to_value(explorer.list(&path, 500)?)?
            };
            println!("{}", serde_json::to_string_pretty(&report)?);
            Ok(())
        }
        Command::Io { pid, interval_ms } => {
            let inspection = collector::snapshot(Some(pid))?
                .selected
                .ok_or_else(|| anyhow::anyhow!("process unavailable"))?;
            let io = storage::sample_process_io(pid, Duration::from_millis(interval_ms))?;
            if io.process_start_ticks != inspection.process.start_ticks.to_string() {
                anyhow::bail!("process identity changed between FD inspection and I/O sample");
            }
            println!(
                "{}",
                serde_json::to_string_pretty(
                    &serde_json::json!({ "io": io, "open_deleted": storage::open_deleted(&inspection) })
                )?
            );
            Ok(())
        }
        Command::Boot { unit } => {
            println!(
                "{}",
                serde_json::to_string_pretty(&boot::report(unit.as_deref())?)?
            );
            Ok(())
        }
        Command::Resolver { pid } => {
            println!(
                "{}",
                serde_json::to_string_pretty(&resolver::inspect(pid)?)?
            );
            Ok(())
        }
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
        Command::Memory {
            pid,
            json,
            interval_ms,
        } => {
            let report = memory::sample(pid, Duration::from_millis(interval_ms))?;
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
                println!(
                    "\nAdvanced memory (exact counters; unavailable fields remain null):\n{}",
                    serde_json::to_string_pretty(&serde_json::json!({
                        "pressure": report.pressure, "cgroup": report.cgroup,
                        "regions": report.regions, "fault_rates": report.fault_rates
                    }))?
                );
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
