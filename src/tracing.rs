//! Explicit, bounded Linux tracing using installed tools; never elevates privileges.
//!
//! `TraceManager` is blocking: HTTP callers should use `spawn_blocking`. It owns
//! only the tracer, never the attached process. Dropping it stops and reaps that
//! tracer. Reports are immutable after completion and may contain sensitive data.
//!
//! Requires an installed `strace` (syscalls) or `perf` (aggregate counters), plus
//! the target's existing kernel permissions. Native eBPF and sampled call stacks
//! are not implemented. Empty `tids` selects at most 256 initially visible tasks.
//! Durations are 100..=30_000 ms, records 1..=20_000, raw output 1 KiB..=8 MiB,
//! string arguments 16..=1024 bytes each, with 16 KiB lines and 64 diagnostics.
mod perf;
mod strace;

use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const MAX_LINE: usize = 16 * 1024;
const MAX_DIAGNOSTICS: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TraceBackend {
    Strace,
    PerfStat,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TraceOptions {
    pub pid: u32,
    #[serde(default)]
    pub expected_start_ticks: Option<String>,
    /// Empty selects the initially visible threads, not future threads/children.
    #[serde(default)]
    pub tids: Vec<u32>,
    pub backend: TraceBackend,
    pub duration_ms: u64,
    pub max_events: usize,
    pub max_output_bytes: usize,
    pub max_argument_bytes: usize,
}

impl TraceOptions {
    pub fn for_pid(pid: u32) -> Self {
        Self {
            pid,
            expected_start_ticks: None,
            tids: Vec::new(),
            backend: TraceBackend::Strace,
            duration_ms: 5_000,
            max_events: 5_000,
            max_output_bytes: 4 * 1024 * 1024,
            max_argument_bytes: 128,
        }
    }

    fn validate(&self) -> Result<()> {
        if self.pid == 0 || self.pid > i32::MAX as u32 {
            bail!("PID must be between 1 and {}", i32::MAX);
        }
        if !(100..=30_000).contains(&self.duration_ms)
            || !(1..=20_000).contains(&self.max_events)
            || !(1_024..=8 * 1024 * 1024).contains(&self.max_output_bytes)
            || !(16..=1_024).contains(&self.max_argument_bytes)
            || self.tids.len() > 256
        {
            bail!(
                "tracing limits: duration 100..30000ms, events 1..20000, output 1024..8388608 bytes, argument string 16..1024 bytes, at most 256 TIDs"
            );
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct TargetIdentity {
    pub pid: u32,
    /// Decimal strings preserve identity in JavaScript.
    pub start_ticks: String,
    pub pid_namespace: String,
    pub network_namespace: String,
    pub threads: Vec<ThreadIdentity>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ThreadIdentity {
    pub tid: u32,
    pub start_ticks: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum TraceState {
    Running,
    Completed,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
pub struct SyscallEvent {
    pub id: usize,
    pub tid: u32,
    pub syscall: String,
    pub arguments: String,
    pub result: Option<String>,
    pub error: Option<String>,
    pub entry_unix_ns: String,
    /// Derived from the strace entry timestamp plus reported elapsed duration.
    pub return_unix_ns: Option<String>,
    pub duration_ns: Option<String>,
    pub complete: bool,
    pub raw: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TimelineBoundary {
    pub unix_ns: String,
    pub tid: u32,
    pub event_id: usize,
    /// `syscall_entry` or `syscall_return`; not a CPU scheduler state.
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct PerfCounter {
    pub event: String,
    pub value: Option<f64>,
    pub unit: String,
    pub availability: String,
    pub runtime_ns: Option<String>,
    pub running_percent: Option<f64>,
    pub raw: String,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct TraceLimits {
    pub output_bytes: usize,
    pub output_limit_reached: bool,
    pub event_limit_reached: bool,
    pub truncated_records: usize,
    pub unparsed_records: usize,
    pub omitted_diagnostics: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct TraceReport {
    pub schema_version: u32,
    pub session_id: u64,
    pub backend: TraceBackend,
    pub state: TraceState,
    pub options: TraceOptions,
    pub target: TargetIdentity,
    /// strace's explicit attach confirmations, not an assumption from spawning.
    pub attached_tids: Vec<u32>,
    pub started_unix_ms: String,
    pub finished_unix_ms: Option<String>,
    pub stop_reason: Option<String>,
    pub events: Vec<SyscallEvent>,
    pub timeline: Vec<TimelineBoundary>,
    pub counters: Vec<PerfCounter>,
    pub diagnostics: Vec<String>,
    pub limits: TraceLimits,
    pub semantics: Vec<String>,
}

impl TraceReport {
    fn diagnostic(&mut self, text: String) {
        if self.diagnostics.len() < MAX_DIAGNOSTICS {
            self.diagnostics.push(text);
        } else {
            self.limits.omitted_diagnostics += 1;
        }
    }

    fn freeze(&mut self) {
        self.events
            .sort_by_key(|e| (e.entry_unix_ns.parse::<u64>().unwrap_or(u64::MAX), e.id));
        self.timeline = self
            .events
            .iter()
            .flat_map(|event| {
                let mut boundaries = vec![TimelineBoundary {
                    unix_ns: event.entry_unix_ns.clone(),
                    tid: event.tid,
                    event_id: event.id,
                    kind: "syscall_entry".into(),
                }];
                if let Some(at) = &event.return_unix_ns {
                    boundaries.push(TimelineBoundary {
                        unix_ns: at.clone(),
                        tid: event.tid,
                        event_id: event.id,
                        kind: "syscall_return".into(),
                    });
                }
                boundaries
            })
            .collect();
        self.timeline.sort_by_key(|b| {
            (
                b.unix_ns.parse::<u64>().unwrap_or(u64::MAX),
                b.event_id,
                b.kind != "syscall_entry",
            )
        });
        match now_ms() {
            Ok(timestamp) => self.finished_unix_ms = Some(timestamp),
            Err(error) => {
                self.diagnostic(format!("completion timestamp unavailable: {error:#}"));
                self.state = TraceState::Failed;
            }
        }
    }
}

struct Session {
    report: Arc<Mutex<TraceReport>>,
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}

struct TracerChild(Child);

impl Drop for TracerChild {
    fn drop(&mut self) {
        // Child::kill checks its cached exit status after it has been reaped.
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// One active capture and its last frozen report. Concurrent stop is idempotent.
pub struct TraceManager {
    session: Mutex<Option<Session>>,
    next_id: AtomicU64,
}

impl Default for TraceManager {
    fn default() -> Self {
        Self::new()
    }
}

impl TraceManager {
    pub fn new() -> Self {
        Self {
            session: Mutex::new(None),
            next_id: AtomicU64::new(1),
        }
    }

    pub fn start(&self, options: TraceOptions) -> Result<TraceReport> {
        options.validate()?;
        if !cfg!(target_os = "linux") {
            bail!("live tracing requires Linux; strace/perf do not inspect the macOS host");
        }
        let mut slot = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("trace manager lock poisoned"))?;
        if let Some(previous) = slot.as_mut() {
            if previous
                .report
                .lock()
                .map_err(|_| anyhow::anyhow!("trace report lock poisoned"))?
                .state
                == TraceState::Running
            {
                bail!("a trace is already running; explicitly stop it first");
            }
            if let Some(worker) = previous.worker.take() {
                worker
                    .join()
                    .map_err(|_| anyhow::anyhow!("trace worker panicked"))?;
            }
        }
        let target = identity(&options)?;
        let mut command = command(&options, &target);
        let mut child = TracerChild(command.spawn().with_context(|| {
            format!(
                "starting {:?}; install the tool explicitly and check tracing permissions",
                options.backend
            )
        })?);
        let stderr = child
            .0
            .stderr
            .take()
            .context("missing tracer output pipe")?;
        // Check identity again after spawning to detect exit/reuse in the attach window.
        verify_identity(&target)?;
        let report = TraceReport {
            schema_version: 1,
            session_id: self.next_id.fetch_add(1, Ordering::Relaxed),
            backend: options.backend,
            state: TraceState::Running,
            options,
            target,
            attached_tids: Vec::new(),
            started_unix_ms: now_ms()?,
            finished_unix_ms: None,
            stop_reason: None,
            events: Vec::new(),
            timeline: Vec::new(),
            counters: Vec::new(),
            diagnostics: Vec::new(),
            limits: TraceLimits::default(),
            semantics: vec![
                "Explicit attach to initially selected TIDs only; new threads and forked children are not followed. Attach is not atomic; pre/post identity checks cannot eliminate the PID attach race.".into(),
                "strace uses ptrace stops and changes target timing. Syscall elapsed wall time includes waiting and tracer overhead; it is not kernel CPU time.".into(),
                "Entry timestamps are strace epoch wall-clock observations with microsecond precision, not monotonic kernel timestamps. Return timestamps are derived from entry plus -T elapsed duration; wall-clock adjustments can affect ordering.".into(),
                "Arguments/results retain strace -yy FD/socket annotations where available; these are observed evidence, not reconstructed kernel internals or causality. Strings, records, output and events are bounded; unparsed/diagnostic records remain evidence, not fabricated events. Absence is not evidence that an operation did not happen.".into(),
                "perf stat counters are aggregate selected-thread measurements, not call stacks, a sampled profile, or syscall causality. Missing/unsupported counters remain unavailable; kernel permissions and multiplexing affect coverage.".into(),
            ],
        };
        let report = Arc::new(Mutex::new(report));
        let stop = Arc::new(AtomicBool::new(false));
        let worker_report = Arc::clone(&report);
        let worker_stop = Arc::clone(&stop);
        let worker = thread::Builder::new()
            .name("linuxscope-trace".into())
            .spawn(move || supervise(child, stderr, worker_report, worker_stop))
            .context("starting tracing supervisor thread")?;
        *slot = Some(Session {
            report: Arc::clone(&report),
            stop,
            worker: Some(worker),
        });
        let snapshot = report
            .lock()
            .map_err(|_| anyhow::anyhow!("trace report lock poisoned"))?
            .clone();
        Ok(snapshot)
    }

    pub fn snapshot(&self) -> Result<Option<TraceReport>> {
        let slot = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("trace manager lock poisoned"))?;
        slot.as_ref()
            .map(|session| {
                session
                    .report
                    .lock()
                    .map(|r| r.clone())
                    .map_err(|_| anyhow::anyhow!("trace report lock poisoned"))
            })
            .transpose()
    }

    pub fn stop(&self) -> Result<TraceReport> {
        let mut slot = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("trace manager lock poisoned"))?;
        let session = slot.as_mut().context("no trace has been started")?;
        session.stop.store(true, Ordering::Release);
        if let Some(worker) = session.worker.take() {
            worker
                .join()
                .map_err(|_| anyhow::anyhow!("trace worker panicked"))?;
        }
        let report = session
            .report
            .lock()
            .map_err(|_| anyhow::anyhow!("trace report lock poisoned"))?
            .clone();
        Ok(report)
    }
}

impl Drop for TraceManager {
    fn drop(&mut self) {
        if let Ok(Some(session)) = self.session.get_mut() {
            session.stop.store(true, Ordering::Release);
            if let Some(worker) = session.worker.take() {
                let _ = worker.join();
            }
        }
    }
}

fn now_ms() -> Result<String> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .context("system clock precedes the Unix epoch")?
        .as_millis()
        .to_string())
}

fn namespace(pid: u32, name: &str) -> Result<String> {
    Ok(std::fs::read_link(format!("/proc/{pid}/ns/{name}"))?
        .to_string_lossy()
        .into_owned())
}

fn identity(options: &TraceOptions) -> Result<TargetIdentity> {
    let process = crate::collector::process(options.pid)?;
    if let Some(expected) = &options.expected_start_ticks
        && expected != &process.start_ticks.to_string()
    {
        bail!("selected PID lifetime changed before tracing; refresh the process selection");
    }
    if options.pid == std::process::id() {
        bail!("refusing to trace LinuxScope itself");
    }
    let pid_namespace = namespace(options.pid, "pid")?;
    let network_namespace = namespace(options.pid, "net")?;
    if pid_namespace != namespace(std::process::id(), "pid")? {
        bail!("target PID namespace differs from the tracer");
    }
    let mut tids = options.tids.clone();
    if tids.is_empty() {
        for entry in std::fs::read_dir(format!("/proc/{}/task", options.pid))? {
            tids.push(entry?.file_name().to_string_lossy().parse::<u32>()?);
            if tids.len() > 256 {
                bail!("more than 256 threads; select explicit TIDs");
            }
        }
    }
    tids.sort_unstable();
    tids.dedup();
    let mut threads = Vec::new();
    for tid in tids {
        let path = format!("/proc/{}/task/{tid}/stat", options.pid);
        let start = task_start(&std::fs::read_to_string(&path).with_context(|| {
            format!("TID {tid} is not a visible member of PID {}", options.pid)
        })?)?;
        threads.push(ThreadIdentity {
            tid,
            start_ticks: start.to_string(),
        });
    }
    if threads.is_empty() {
        bail!("no live threads selected");
    }
    let target = TargetIdentity {
        pid: options.pid,
        start_ticks: process.start_ticks.to_string(),
        pid_namespace,
        network_namespace,
        threads,
    };
    verify_identity(&target)?;
    Ok(target)
}

fn task_start(stat: &str) -> Result<u64> {
    stat.rsplit_once(')')
        .context("invalid task stat")?
        .1
        .split_whitespace()
        .nth(19)
        .context("missing task start ticks")?
        .parse()
        .context("invalid task start ticks")
}

fn verify_identity(target: &TargetIdentity) -> Result<()> {
    let process =
        crate::collector::process(target.pid).context("target exited or became inaccessible")?;
    if process.start_ticks.to_string() != target.start_ticks
        || namespace(target.pid, "pid")? != target.pid_namespace
        || namespace(target.pid, "net")? != target.network_namespace
    {
        bail!("target identity/namespace changed; capture stopped");
    }
    for thread in &target.threads {
        let path = format!("/proc/{}/task/{}/stat", target.pid, thread.tid);
        match std::fs::read_to_string(path) {
            Ok(stat) if task_start(&stat)?.to_string() != thread.start_ticks => {
                bail!("selected TID {} was reused", thread.tid)
            }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error).context("checking selected thread identity"),
        }
    }
    Ok(())
}

fn command(options: &TraceOptions, target: &TargetIdentity) -> Command {
    let mut command = match options.backend {
        TraceBackend::Strace => {
            let mut command = Command::new("strace");
            command
                .args(["-ttt", "-T", "-yy", "-s"])
                .arg(options.max_argument_bytes.to_string());
            for tid in &target.threads {
                command.arg("-p").arg(tid.tid.to_string());
            }
            command
        }
        TraceBackend::PerfStat => {
            let mut command = Command::new("perf");
            command
                .args([
                    "stat",
                    "--no-big-num",
                    "--no-inherit",
                    "-x",
                    "\t",
                    "-e",
                    "task-clock,context-switches,cpu-migrations,page-faults,cycles,instructions",
                    "-t",
                ])
                .arg(
                    target
                        .threads
                        .iter()
                        .map(|t| t.tid.to_string())
                        .collect::<Vec<_>>()
                        .join(","),
                );
            command
        }
    };
    command
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    command
}

enum Output {
    Line(String),
    Truncated(String),
    Error(String),
    Eof(usize),
}

fn read_output(mut input: impl Read, tx: mpsc::SyncSender<Output>, limit: usize) {
    let mut buffer = [0; 4096];
    let mut line = Vec::new();
    let mut truncated = false;
    let mut total = 0;
    loop {
        let size = match input.read(&mut buffer) {
            Ok(0) => break,
            Ok(size) => size,
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(error) => {
                let _ = tx.send(Output::Error(error.to_string()));
                return;
            }
        };
        for byte in &buffer[..size] {
            total += 1;
            if total > limit {
                let _ = tx.send(Output::Error("output byte limit reached".into()));
                return;
            }
            if *byte == b'\n' {
                let text = String::from_utf8_lossy(&line).into_owned();
                let message = if truncated {
                    Output::Truncated(text)
                } else {
                    Output::Line(text)
                };
                if tx.send(message).is_err() {
                    return;
                }
                line.clear();
                truncated = false;
            } else if line.len() < MAX_LINE {
                line.push(*byte);
            } else {
                truncated = true;
            }
        }
    }
    if !line.is_empty() {
        let _ = tx.send(Output::Truncated(
            String::from_utf8_lossy(&line).into_owned(),
        ));
    }
    let _ = tx.send(Output::Eof(total));
}

fn supervise(
    mut owned_child: TracerChild,
    stderr: std::process::ChildStderr,
    shared: Arc<Mutex<TraceReport>>,
    stop: Arc<AtomicBool>,
) {
    let child = &mut owned_child.0;
    let (tx, rx) = mpsc::sync_channel(32);
    let (options, target) = match shared.lock() {
        Ok(report) => (report.options.clone(), report.target.clone()),
        Err(_) => {
            return;
        }
    };
    let output_limit = options.max_output_bytes;
    let reader = match thread::Builder::new()
        .name("linuxscope-trace-output".into())
        .spawn(move || read_output(stderr, tx, output_limit))
    {
        Ok(reader) => reader,
        Err(error) => {
            if let Ok(mut report) = shared.lock() {
                report.state = TraceState::Failed;
                report.stop_reason = Some("output_reader_error".into());
                report.diagnostic(format!("starting output reader: {error}"));
                report.freeze();
            }
            return;
        }
    };
    let begin = Instant::now();
    let mut parser = strace::Parser::new(target.threads.iter().map(|t| t.tid).collect());
    let mut reason = None;
    let mut failed = false;
    let mut interrupt_at = None;
    let mut exited = None;
    let mut eof = false;
    while exited.is_none() || !eof {
        if reason.is_none() {
            if stop.load(Ordering::Acquire) {
                reason = Some("explicit_stop".to_owned());
            } else if begin.elapsed() >= Duration::from_millis(options.duration_ms) {
                reason = Some("duration_limit".to_owned());
            } else if let Err(error) = verify_identity(&target) {
                reason = Some("target_exited_or_identity_changed".to_owned());
                failed = true;
                if let Ok(mut report) = shared.lock() {
                    report.diagnostic(format!("{error:#}"));
                }
            }
        }
        if reason.is_some() && interrupt_at.is_none() && exited.is_none() {
            // Only our unreaped child PID is signalled; no target or process group.
            #[cfg(unix)]
            unsafe {
                libc::kill(child.id() as i32, libc::SIGINT);
            }
            interrupt_at = Some(Instant::now());
        }
        if interrupt_at.is_some_and(|at| at.elapsed() >= Duration::from_millis(750))
            && exited.is_none()
        {
            if let Ok(mut report) = shared.lock() {
                report.diagnostic("tracer did not stop gracefully; killing only the owned tracer. Final records may be incomplete.".into());
            }
            failed = true;
            if let Err(error) = child.kill()
                && let Ok(mut report) = shared.lock()
            {
                report.diagnostic(format!("forcing tracer stop: {error}"));
            }
            interrupt_at = Some(Instant::now());
        }
        match rx.recv_timeout(Duration::from_millis(20)) {
            Ok(message) => {
                let Ok(mut report) = shared.lock() else {
                    break;
                };
                match message {
                    Output::Line(line) => {
                        report.limits.output_bytes =
                            (report.limits.output_bytes + line.len() + 1).min(output_limit);
                        if reason.as_deref() != Some("event_limit") {
                            match options.backend {
                                TraceBackend::Strace => parser.line(&line, &mut report),
                                TraceBackend::PerfStat => perf::line(&line, &mut report),
                            }
                        }
                        if report.events.len() + report.counters.len() >= options.max_events {
                            report.limits.event_limit_reached = true;
                            reason = Some("event_limit".into());
                        }
                    }
                    Output::Truncated(line) => {
                        report.limits.truncated_records += 1;
                        report.limits.output_bytes =
                            (report.limits.output_bytes + line.len()).min(output_limit);
                        report.diagnostic(format!(
                            "truncated/unclosed record (not interpreted): {line}"
                        ));
                    }
                    Output::Error(error) => {
                        if error == "output byte limit reached" {
                            report.limits.output_limit_reached = true;
                            report.limits.output_bytes = output_limit;
                            reason = Some("output_limit".into());
                        } else {
                            report.diagnostic(format!("tracer output read failed: {error}"));
                            reason = Some("output_error".into());
                            failed = true;
                        }
                        eof = true;
                    }
                    Output::Eof(bytes) => {
                        report.limits.output_bytes = bytes;
                        eof = true;
                    }
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                eof = true;
                if exited.is_none() {
                    thread::sleep(Duration::from_millis(20));
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
        if exited.is_none() {
            match child.try_wait() {
                Ok(Some(status)) => {
                    if reason.is_none() && !status.success() {
                        failed = true;
                        reason = Some("backend_error".into());
                        if let Ok(mut report) = shared.lock() {
                            report.diagnostic(format!("tracer exited with {status}; check installed tool, ptrace/perf policy and target permissions"));
                        }
                    }
                    exited = Some(status);
                }
                Ok(None) => {}
                Err(error) => {
                    failed = true;
                    reason = Some("wait_error".into());
                    if let Ok(mut report) = shared.lock() {
                        report.diagnostic(format!("waiting for tracer: {error}"));
                    }
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
            }
        }
    }
    // Drop the receiver first: a stopped parser must not deadlock a bounded sender.
    drop(rx);
    if exited.is_none() {
        let _ = child.kill();
        let _ = child.wait();
    }
    let reader_failed = reader.join().is_err();
    if let Ok(mut report) = shared.lock() {
        parser.finish(&mut report);
        if reader_failed {
            report.diagnostic("output reader panicked".into());
            failed = true;
        }
        if options.backend == TraceBackend::PerfStat
            && !report.counters.iter().any(|c| c.value.is_some())
        {
            report.diagnostic("no usable perf counters returned; permissions/events unavailable or capture stopped before a measurement".into());
            failed = true;
        }
        if options.backend == TraceBackend::Strace
            && report.attached_tids.len() != target.threads.len()
        {
            report.diagnostic("not all selected TIDs have an explicit strace attach confirmation; inspect diagnostics for permissions or exited threads".into());
            failed = true;
        }
        report.state = if failed {
            TraceState::Failed
        } else {
            TraceState::Completed
        };
        report.stop_reason = Some(reason.unwrap_or_else(|| "backend_exited".into()));
        report.freeze();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn report(tids: &[u32]) -> TraceReport {
        TraceReport {
            schema_version: 1,
            session_id: 1,
            backend: TraceBackend::Strace,
            state: TraceState::Running,
            options: TraceOptions::for_pid(tids[0]),
            target: TargetIdentity {
                pid: tids[0],
                start_ticks: "1".into(),
                pid_namespace: "pid:[1]".into(),
                network_namespace: "net:[1]".into(),
                threads: tids
                    .iter()
                    .map(|tid| ThreadIdentity {
                        tid: *tid,
                        start_ticks: "1".into(),
                    })
                    .collect(),
            },
            attached_tids: Vec::new(),
            started_unix_ms: "1".into(),
            finished_unix_ms: None,
            stop_reason: None,
            events: Vec::new(),
            timeline: Vec::new(),
            counters: Vec::new(),
            diagnostics: Vec::new(),
            limits: TraceLimits::default(),
            semantics: Vec::new(),
        }
    }

    #[test]
    fn parses_interleaved_syscalls_with_errors_and_fd_evidence() {
        let mut report = report(&[20, 21]);
        let mut parser = strace::Parser::new(vec![20, 21]);
        for line in [
            "strace: Process 20 attached",
            "strace: Process 21 attached",
            "[pid    20] 1700000000.000001 read(3</tmp/x>,  <unfinished ...>",
            "21 1700000000.000002 openat(AT_FDCWD, \"/missing\", O_RDONLY) = -1 ENOENT (No such file or directory) <0.000003>",
            "[pid 20] 1700000000.000100 <... read resumed>\"hi\", 2) = 2 <0.000099>",
            "21 1700000000.000101 exit_group(0) = ?",
            "21 1700000000.000102 +++ exited with 0 +++",
            "strace: Process 20 detached",
        ] {
            parser.line(line, &mut report);
        }
        parser.finish(&mut report);
        report.freeze();
        assert_eq!(report.attached_tids, vec![20, 21]);
        assert_eq!(report.events.len(), 3);
        assert_eq!(report.events[0].syscall, "read");
        assert_eq!(report.events[0].arguments, "3</tmp/x>,  \"hi\", 2");
        assert_eq!(report.events[0].duration_ns.as_deref(), Some("99000"));
        assert_eq!(
            report.events[0].return_unix_ns.as_deref(),
            Some("1700000000000100000")
        );
        assert_eq!(report.events[0].raw.len(), 2);
        assert_eq!(report.events[1].error.as_deref(), Some("ENOENT"));
        assert!(!report.events[2].complete);
        assert!(report.events[2].return_unix_ns.is_none());
        assert_eq!(report.timeline.len(), 5);
        assert_eq!(report.timeline[2].event_id, report.events[1].id);
    }

    #[test]
    fn preserves_unmatched_and_partial_evidence_without_inventing_returns() {
        let mut report = report(&[20]);
        let mut parser = strace::Parser::new(vec![20]);
        for line in [
            "1700000000.000001 <... read resumed>\"hi\", 2) = 2 <0.1>",
            "1700000000.000002 read(3,  <unfinished ...>",
            "1700000000.000003 <... write resumed>\"hi\", 2) = 2 <0.1>",
            "1700000000.000004 poll([{fd=3}], 1, -1 <unfinished ...>",
            "1700000000.000005 --- SIGINT {si_signo=SIGINT} ---",
            "strace: attach: ptrace(PTRACE_SEIZE, 20): Operation not permitted",
            "1700000000.000006 write(1, \"truncated",
        ] {
            parser.line(line, &mut report);
        }
        parser.finish(&mut report);
        report.freeze();
        assert_eq!(report.events.len(), 2);
        assert!(
            report
                .events
                .iter()
                .all(|e| !e.complete && e.return_unix_ns.is_none())
        );
        assert_eq!(report.timeline.len(), 2);
        assert_eq!(report.diagnostics.len(), 5);
    }

    #[test]
    fn parser_limits_pending_records_and_diagnostics() {
        let mut report = report(&[20, 21]);
        report.options.max_events = 1;
        let mut parser = strace::Parser::new(vec![20, 21]);
        parser.line("20 1700000000.1 read(1, <unfinished ...>", &mut report);
        parser.line("21 1700000000.2 read(1, <unfinished ...>", &mut report);
        for _ in 0..100 {
            parser.line("not an event", &mut report);
        }
        parser.finish(&mut report);
        assert_eq!(report.events.len(), 1);
        assert!(report.limits.event_limit_reached);
        assert_eq!(report.diagnostics.len(), MAX_DIAGNOSTICS);
        assert_eq!(report.limits.omitted_diagnostics, 36);
    }

    #[test]
    fn perf_retains_unavailable_and_multiplexed_counter_evidence() {
        let mut report = report(&[20]);
        for line in [
            "5.123456\tmsec\ttask-clock\t5123456\t50.00\t0.5\tCPUs utilized",
            "<not supported>\t\tcycles\t0\t100.00",
            "<not counted>\t\tinstructions\t0\t0.00",
            "nan\t\tpage-faults\t0\t0.00",
            "Error:",
            "No permission to enable task-clock event.",
        ] {
            perf::line(line, &mut report);
        }
        assert_eq!(report.counters.len(), 4);
        assert_eq!(report.counters[0].value, Some(5.123456));
        assert_eq!(report.counters[0].running_percent, Some(50.0));
        assert_eq!(report.counters[0].runtime_ns.as_deref(), Some("5123456"));
        assert_eq!(report.counters[1].availability, "<not supported>");
        assert!(report.counters[1..].iter().all(|c| c.value.is_none()));
        assert_eq!(report.diagnostics.len(), 2);
        serde_json::to_string(&report).unwrap();
    }

    #[test]
    fn perf_preserves_modifiers_on_actual_software_and_unsupported_hardware_events() {
        let mut report = report(&[20]);
        perf::line(
            "1.00\tmsec\ttask-clock:u\t996668\t100.00\t0.008\tCPUs utilized",
            &mut report,
        );
        perf::line("<not supported>\t\tcycles:u\t0\t100.00\t\t", &mut report);
        perf::line("4\t\tunknown-event:u\t0\t100.00", &mut report);
        assert_eq!(report.counters.len(), 2);
        assert_eq!(report.counters[0].event, "task-clock:u");
        assert_eq!(report.counters[0].value, Some(1.0));
        assert_eq!(report.counters[1].event, "cycles:u");
        assert_eq!(report.counters[1].value, None);
        assert_eq!(report.counters[1].availability, "<not supported>");
        assert_eq!(report.diagnostics.len(), 1);
    }

    #[test]
    fn bounds_reject_invalid_options_before_launch() {
        let mut options = TraceOptions::for_pid(0);
        assert!(options.validate().is_err());
        options.pid = 1;
        options.duration_ms = 30_001;
        assert!(options.validate().is_err());
        options.duration_ms = 100;
        options.max_argument_bytes = 1025;
        assert!(options.validate().is_err());
    }

    #[test]
    fn line_reader_bounds_records_and_total_bytes() {
        let (tx, rx) = mpsc::sync_channel(8);
        let input = format!("{}\npartial", "x".repeat(MAX_LINE + 100));
        read_output(input.as_bytes(), tx, 32_000);
        assert!(matches!(rx.recv().unwrap(), Output::Truncated(s) if s.len() == MAX_LINE));
        assert!(matches!(rx.recv().unwrap(), Output::Truncated(s) if s == "partial"));
        let (tx, rx) = mpsc::sync_channel(8);
        read_output("abcdefgh".as_bytes(), tx, 4);
        assert!(matches!(rx.recv().unwrap(), Output::Error(_)));
    }

    #[test]
    #[cfg(not(target_os = "linux"))]
    fn unsupported_platform_is_an_explicit_error() {
        assert!(
            TraceManager::new()
                .start(TraceOptions::for_pid(1))
                .unwrap_err()
                .to_string()
                .contains("requires Linux")
        );
    }

    #[cfg(target_os = "linux")]
    struct OwnedTarget(Child);

    #[cfg(target_os = "linux")]
    impl Drop for OwnedTarget {
        fn drop(&mut self) {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }

    #[cfg(target_os = "linux")]
    fn owned_target() -> OwnedTarget {
        use std::io::BufRead;
        let mut child = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "tracing::tests::owned_trace_target",
                "--ignored",
                "--nocapture",
            ])
            .env("LINUXSCOPE_TRACE_FIXTURE", "1")
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let stdout = child.stdout.take().unwrap();
        let mut reader = std::io::BufReader::new(stdout);
        let mut line = String::new();
        loop {
            assert_ne!(
                reader.read_line(&mut line).unwrap(),
                0,
                "fixture did not become ready"
            );
            if line.contains("TRACE_FIXTURE_READY") {
                break;
            }
            line.clear();
        }
        OwnedTarget(child)
    }

    /// Explicitly opt in only inside an isolated container; never selects host tasks.
    #[test]
    #[ignore = "helper process for isolated Linux tracing tests"]
    #[cfg(target_os = "linux")]
    fn owned_trace_target() {
        use std::io::{Read, Seek, Write};
        if std::env::var("LINUXSCOPE_TRACE_FIXTURE").as_deref() != Ok("1") {
            return;
        }
        let worker = thread::spawn(|| {
            let mut file = tempfile::tempfile().unwrap();
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let until = Instant::now() + Duration::from_secs(8);
            while Instant::now() < until {
                file.rewind().unwrap();
                file.write_all(b"linuxscope tracing fixture").unwrap();
                file.rewind().unwrap();
                let mut bytes = [0; 8];
                file.read_exact(&mut bytes).unwrap();
                let _ = std::fs::File::open("/linuxscope-fixture-does-not-exist");
                let stream = std::net::TcpStream::connect(listener.local_addr().unwrap()).unwrap();
                let (accepted, _) = listener.accept().unwrap();
                drop((stream, accepted));
                thread::sleep(Duration::from_millis(5));
            }
        });
        thread::sleep(Duration::from_millis(30));
        println!("TRACE_FIXTURE_READY");
        worker.join().unwrap();
    }

    #[test]
    #[ignore = "requires installed strace in an isolated Linux container"]
    #[cfg(target_os = "linux")]
    fn linux_live_strace_capture() {
        let mut target = owned_target();
        let manager = TraceManager::new();
        let mut options = TraceOptions::for_pid(target.0.id());
        options.duration_ms = 250;
        options.expected_start_ticks = Some("0".into());
        assert!(
            manager
                .start(options.clone())
                .unwrap_err()
                .to_string()
                .contains("lifetime")
        );
        options.expected_start_ticks = Some(
            crate::collector::process(target.0.id())
                .unwrap()
                .start_ticks
                .to_string(),
        );
        let started = manager.start(options.clone()).unwrap();
        assert!(started.target.threads.len() >= 2);
        assert!(manager.start(options.clone()).is_err());
        thread::sleep(Duration::from_millis(450));
        let report = manager.stop().unwrap();
        eprintln!(
            "strace state={:?}, tids={}, events={}, boundaries={}, limits={:?}, diagnostics={:?}",
            report.state,
            report.attached_tids.len(),
            report.events.len(),
            report.timeline.len(),
            report.limits,
            report.diagnostics
        );
        assert_eq!(report.state, TraceState::Completed);
        assert_eq!(report.stop_reason.as_deref(), Some("duration_limit"));
        assert!(
            report
                .events
                .iter()
                .any(|e| e.error.as_deref() == Some("ENOENT"))
        );
        assert!(report.events.iter().any(|e| e.arguments.contains('<')));
        assert!(report.events.iter().any(|e| e.syscall == "connect"));
        assert!(
            report
                .timeline
                .windows(2)
                .all(|pair| pair[0].unix_ns.parse::<u64>().unwrap()
                    <= pair[1].unix_ns.parse::<u64>().unwrap())
        );
        assert!(
            target.0.try_wait().unwrap().is_none(),
            "stop killed the attached target"
        );
        let frozen = serde_json::to_string(&report).unwrap();
        assert_eq!(
            frozen,
            serde_json::to_string(&manager.snapshot().unwrap().unwrap()).unwrap()
        );
        assert_eq!(
            frozen,
            serde_json::to_string(&manager.stop().unwrap()).unwrap()
        );
        options.duration_ms = 5_000;
        manager.start(options).unwrap();
        thread::sleep(Duration::from_millis(80));
        assert_eq!(
            manager.stop().unwrap().stop_reason.as_deref(),
            Some("explicit_stop")
        );
        assert!(target.0.try_wait().unwrap().is_none());
        let mut selected = TraceOptions::for_pid(target.0.id());
        let worker_tid = started.target.threads.iter().map(|t| t.tid).max().unwrap();
        selected.tids = vec![worker_tid];
        manager.start(selected).unwrap();
        thread::sleep(Duration::from_millis(80));
        let single = manager.snapshot().unwrap().unwrap();
        assert_eq!(single.target.threads.len(), 1);
        assert!(!single.events.is_empty());
        assert!(single.events.iter().all(|e| e.tid == worker_tid));
        let tid = unsafe { libc::syscall(libc::SYS_gettid) };
        let children = std::fs::read_to_string(format!("/proc/self/task/{tid}/children")).unwrap();
        let tracer_pids: Vec<u32> = children
            .split_whitespace()
            .map(|p| p.parse::<u32>().unwrap())
            .filter(|pid| *pid != target.0.id())
            .collect();
        assert_eq!(tracer_pids.len(), 1);
        drop(manager);
        assert!(
            !std::path::Path::new(&format!("/proc/{}", tracer_pids[0])).exists(),
            "dropped manager left a tracer child"
        );
        assert!(target.0.try_wait().unwrap().is_none());
    }

    #[test]
    #[ignore = "requires installed strace in an isolated Linux container"]
    #[cfg(target_os = "linux")]
    fn linux_live_capture_limits_and_target_exit() {
        let mut target = owned_target();
        let manager = TraceManager::new();
        let mut options = TraceOptions::for_pid(target.0.id());
        options.max_events = 3;
        manager.start(options.clone()).unwrap();
        thread::sleep(Duration::from_millis(200));
        let report = manager.stop().unwrap();
        assert_eq!(report.events.len(), 3);
        assert!(report.limits.event_limit_reached);
        assert!(target.0.try_wait().unwrap().is_none());
        options.max_events = 5_000;
        options.max_output_bytes = 1_024;
        manager.start(options.clone()).unwrap();
        thread::sleep(Duration::from_millis(200));
        let report = manager.stop().unwrap();
        assert!(report.limits.output_limit_reached);
        assert_eq!(report.limits.output_bytes, 1_024);
        assert!(target.0.try_wait().unwrap().is_none());
        options.max_output_bytes = 4 * 1024 * 1024;
        manager.start(options).unwrap();
        thread::sleep(Duration::from_millis(80));
        target.0.kill().unwrap();
        target.0.wait().unwrap();
        thread::sleep(Duration::from_millis(100));
        assert_ne!(
            manager.snapshot().unwrap().unwrap().state,
            TraceState::Running
        );
    }

    #[test]
    #[ignore = "requires installed perf in an isolated Linux container"]
    #[cfg(target_os = "linux")]
    fn linux_live_perf_reports_real_permission_result() {
        let mut target = owned_target();
        let manager = TraceManager::new();
        let mut options = TraceOptions::for_pid(target.0.id());
        options.backend = TraceBackend::PerfStat;
        options.duration_ms = 150;
        manager.start(options).unwrap();
        thread::sleep(Duration::from_millis(300));
        let report = manager.stop().unwrap();
        eprintln!("{}", serde_json::to_string(&report).unwrap());
        if report.state == TraceState::Completed {
            assert!(report.counters.iter().any(|c| c.value.is_some()));
        } else {
            assert_eq!(report.state, TraceState::Failed);
            assert!(report.diagnostics.iter().any(|d| d.contains("permission")
                || d.contains("Permission")
                || d.contains("not supported")));
        }
        assert!(target.0.try_wait().unwrap().is_none());
    }

    #[test]
    #[ignore = "read-only capability probe inside the isolated Linux validation container"]
    #[cfg(target_os = "linux")]
    fn linux_native_bpf_probe() {
        // A null, zero-sized attribute cannot load a program, create a map or attach.
        let result = unsafe { libc::syscall(libc::SYS_bpf, 0, std::ptr::null::<u8>(), 0) };
        assert_eq!(result, -1);
        let error = std::io::Error::last_os_error();
        eprintln!("native BPF invalid-attribute capability probe: {error}");
        assert!(matches!(
            error.raw_os_error(),
            Some(libc::EPERM | libc::EINVAL | libc::EFAULT | libc::ENOSYS)
        ));
    }
}
