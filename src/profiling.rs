//! Explicit, bounded installed-perf profiles. Blocking methods belong on spawn_blocking.
//! No privileged setup, executable input, or implicit capture. Only the last report is retained.
#[path = "profiling/parse.rs"]
mod parse;

use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Read,
    process::{Child, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ProfileMode {
    OnCpu,
    OffCpu,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProfileOptions {
    pub pid: u32,
    pub start_ticks: String,
    pub mode: ProfileMode,
    pub duration_ms: u64,
    pub max_samples: usize,
    pub max_output_bytes: usize,
}

impl ProfileOptions {
    fn validate(&self) -> Result<()> {
        if self.pid == 0
            || self.pid > i32::MAX as u32
            || self.start_ticks.is_empty()
            || !self.start_ticks.bytes().all(|b| b.is_ascii_digit())
            || !(100..=30_000).contains(&self.duration_ms)
            || !(1..=20_000).contains(&self.max_samples)
            || !(65_536..=8 * 1024 * 1024).contains(&self.max_output_bytes)
        {
            bail!(
                "Profile requires a selected PID/start_ticks, duration 100..30000ms, samples 1..20000 and bytes 65536..8388608"
            );
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct ProfileTarget {
    pub pid: u32,
    pub start_ticks: String,
    pub pid_namespace: String,
    pub threads: Vec<ProfileThread>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProfileThread {
    pub tid: u32,
    pub start_ticks: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ProfileState {
    Running,
    Completed,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
pub struct StackWeight {
    /// Root to leaf. Unresolved addresses are kept, never silently replaced by symbols.
    pub frames: Vec<String>,
    pub category: String,
    /// Decimal integer: samples for on_cpu; observed nanoseconds for off_cpu.
    pub weight: String,
    pub observations: usize,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct ProfileCoverage {
    pub samples: usize,
    pub scheduler_events: usize,
    pub lost_events: usize,
    pub unresolved_frames: usize,
    pub unparsed_records: usize,
    pub incomplete_intervals: usize,
    pub missing_stacks: usize,
    pub output_limit_reached: bool,
    pub sample_limit_reached: bool,
    pub raw_bytes: u64,
    pub decoded_bytes: usize,
    pub omitted_diagnostics: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProfileReport {
    pub schema_version: u32,
    pub session_id: u64,
    pub state: ProfileState,
    pub mode: ProfileMode,
    pub options: ProfileOptions,
    pub target: ProfileTarget,
    pub started_unix_ms: String,
    pub finished_unix_ms: Option<String>,
    pub stop_reason: Option<String>,
    pub weight_unit: String,
    pub stacks: Vec<StackWeight>,
    pub diagnostics: Vec<String>,
    pub coverage: ProfileCoverage,
    pub semantics: Vec<String>,
}

impl ProfileReport {
    fn diagnostic(&mut self, message: impl Into<String>) {
        if self.diagnostics.len() < 64 {
            self.diagnostics.push(message.into());
        } else {
            self.coverage.omitted_diagnostics += 1;
        }
    }
}

struct Session {
    report: Arc<Mutex<ProfileReport>>,
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}

pub struct ProfileManager {
    session: Mutex<Option<Session>>,
    next_id: AtomicU64,
}

impl Default for ProfileManager {
    fn default() -> Self {
        Self::new()
    }
}

impl ProfileManager {
    pub fn new() -> Self {
        Self {
            session: Mutex::new(None),
            next_id: AtomicU64::new(1),
        }
    }

    pub fn start(&self, options: ProfileOptions) -> Result<ProfileReport> {
        options.validate()?;
        if !cfg!(target_os = "linux") {
            bail!("Live profiling requires Linux and installed perf; this host is unsupported");
        }
        let mut slot = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("profile lock poisoned"))?;
        if let Some(previous) = slot.as_mut() {
            if previous
                .report
                .lock()
                .map_err(|_| anyhow::anyhow!("profile report lock poisoned"))?
                .state
                == ProfileState::Running
            {
                bail!("A profile is running; explicitly Stop before starting another");
            }
            if let Some(worker) = previous.worker.take() {
                worker
                    .join()
                    .map_err(|_| anyhow::anyhow!("profile supervisor panicked"))?;
            }
        }
        let target = identity(&options)?;
        let directory = tempfile::Builder::new()
            .prefix("linuxscope-profile-")
            .tempdir()?;
        let data = directory.path().join("perf.data");
        let stderr_file = tempfile::tempfile()?;
        let mut command = record_command(&options, &target, &data);
        command.stderr(Stdio::from(stderr_file.try_clone()?));
        set_file_limit(&mut command, options.max_output_bytes as u64);
        let child = OwnedChild(command.spawn().context("Starting installed perf failed; install perf explicitly and check existing permissions")?);
        verify(&target)?;
        let report = ProfileReport {
            schema_version: 1, session_id: self.next_id.fetch_add(1, Ordering::Relaxed),
            state: ProfileState::Running, mode: options.mode,
            weight_unit: if options.mode == ProfileMode::OnCpu { "samples" } else { "nanoseconds" }.into(),
            options, target, started_unix_ms: now_ms()?, finished_unix_ms: None,
            stop_reason: None, stacks: vec![], diagnostics: vec![], coverage: ProfileCoverage::default(),
            semantics: vec![
                "User-initiated bounded installed perf; no sudo, sysctl changes, eBPF daemon or arbitrary executable input.".into(),
                "Initially visible threads only (at most 256), no inherited children/new threads. Selected PID/TID start ticks and PID namespace checked before/after attach and during capture; checks cannot eliminate the non-atomic PID attach race.".into(),
                "On-CPU: 99Hz cpu-clock samples, not exact CPU duration or instruction attribution. Short bursts, frame-pointer omission, kernel restrictions and profiling overhead bias stacks; unresolved frames remain visible.".into(),
                "Off-CPU: observed sched_switch out/in intervals only, with sched_wakeup boundaries when present. Blocked = non-runnable switch-out until observed wakeup; runnable = runnable switch-out or wakeup until switch-in. Missing wakeup stays unclassified. Neither state establishes I/O vs lock causality.".into(),
                "Off-CPU requires system-wide scheduler tracepoint access in the initial Linux PID namespace; namespace-local scheduler PID filters are unsupported. Each event is kernel-filtered to initially selected TIDs. Switch-out call chains require kernel stack permissions; sleeping user stacks may not unwind.".into(),
                "Lost/unparsed events, missing stacks, open intervals, early tool exit, identity changes and limits mean incomplete evidence. No boundary extrapolation; absence is not zero. Recording is duration/byte bounded with a small ring and a hard per-file size limit; decoding is separately byte/sample bounded. At most 64 frames per stack; deeper call chains may be truncated.".into(),
            ],
        };
        let shared = Arc::new(Mutex::new(report));
        let stop = Arc::new(AtomicBool::new(false));
        let worker_report = Arc::clone(&shared);
        let worker_stop = Arc::clone(&stop);
        let worker = thread::Builder::new()
            .name("linuxscope-profile".into())
            .spawn(move || {
                let result = collect(child, &data, stderr_file, &worker_report, &worker_stop);
                if let Ok(mut report) = worker_report.lock() {
                    if let Err(error) = result {
                        report.state = ProfileState::Failed;
                        report.diagnostic(format!("{error:#}"));
                    } else if report.state == ProfileState::Running {
                        report.state = ProfileState::Completed;
                    }
                    match now_ms() {
                        Ok(time) => report.finished_unix_ms = Some(time),
                        Err(error) => {
                            report.state = ProfileState::Failed;
                            report.diagnostic(error.to_string());
                        }
                    }
                }
                drop(directory);
            })
            .context("Starting profile supervisor")?;
        *slot = Some(Session {
            report: Arc::clone(&shared),
            stop,
            worker: Some(worker),
        });
        let snapshot = shared
            .lock()
            .map_err(|_| anyhow::anyhow!("profile report lock poisoned"))?
            .clone();
        Ok(snapshot)
    }

    pub fn snapshot(&self) -> Result<Option<ProfileReport>> {
        let slot = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("profile lock poisoned"))?;
        slot.as_ref()
            .map(|s| {
                s.report
                    .lock()
                    .map(|r| r.clone())
                    .map_err(|_| anyhow::anyhow!("profile report lock poisoned"))
            })
            .transpose()
    }

    pub fn stop(&self) -> Result<ProfileReport> {
        let mut slot = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("profile lock poisoned"))?;
        let session = slot.as_mut().context("No profile has been started")?;
        session.stop.store(true, Ordering::Release);
        if let Some(worker) = session.worker.take() {
            worker
                .join()
                .map_err(|_| anyhow::anyhow!("profile supervisor panicked"))?;
        }
        let report = session
            .report
            .lock()
            .map_err(|_| anyhow::anyhow!("profile report lock poisoned"))?
            .clone();
        Ok(report)
    }
}

impl Drop for ProfileManager {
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
        .context("Clock precedes Unix epoch")?
        .as_millis()
        .to_string())
}

fn start_ticks(stat: &str) -> Result<String> {
    let ticks = stat
        .rsplit_once(')')
        .context("Invalid proc stat")?
        .1
        .split_whitespace()
        .nth(19)
        .context("Missing proc start ticks")?;
    ticks.parse::<u64>().context("Invalid proc start ticks")?;
    Ok(ticks.into())
}

fn namespace(pid: u32) -> Result<String> {
    Ok(fs::read_link(format!("/proc/{pid}/ns/pid"))?
        .to_string_lossy()
        .into_owned())
}

fn identity(options: &ProfileOptions) -> Result<ProfileTarget> {
    if options.pid == std::process::id() {
        bail!("Refusing to profile LinuxScope itself");
    }
    let actual = start_ticks(&fs::read_to_string(format!("/proc/{}/stat", options.pid))?)?;
    if actual != options.start_ticks {
        bail!("Selected PID lifetime changed; refresh selection");
    }
    let pid_namespace = namespace(options.pid)?;
    if pid_namespace != namespace(std::process::id())? {
        bail!("Selected process PID namespace differs from profiler");
    }
    // sched trace fields use task_pid_nr(), not namespace-local perf_event_open IDs.
    // Linux assigns PROC_PID_INIT_INO (0xEFFFFFFC) to its initial PID namespace.
    if options.mode == ProfileMode::OffCpu && pid_namespace != "pid:[4026531836]" {
        bail!(
            "Off-CPU scheduler filters require the initial Linux PID namespace; namespace-local PIDs cannot be treated as measured host scheduler IDs"
        );
    }
    let mut threads = Vec::new();
    for entry in fs::read_dir(format!("/proc/{}/task", options.pid))? {
        let tid = entry?.file_name().to_string_lossy().parse::<u32>()?;
        let ticks = start_ticks(&fs::read_to_string(format!(
            "/proc/{}/task/{tid}/stat",
            options.pid
        ))?)?;
        threads.push(ProfileThread {
            tid,
            start_ticks: ticks,
        });
        if threads.len() > 256 {
            bail!("Profiling scope exceeds 256 initially visible threads");
        }
    }
    if threads.is_empty() {
        bail!("No initially visible threads");
    }
    threads.sort_by_key(|t| t.tid);
    let target = ProfileTarget {
        pid: options.pid,
        start_ticks: actual,
        pid_namespace,
        threads,
    };
    verify(&target)?;
    Ok(target)
}

fn verify(target: &ProfileTarget) -> Result<()> {
    if start_ticks(
        &fs::read_to_string(format!("/proc/{}/stat", target.pid))
            .context("Selected process exited or became inaccessible")?,
    )? != target.start_ticks
        || namespace(target.pid)? != target.pid_namespace
    {
        bail!("Selected PID lifetime/namespace changed; profiling stopped");
    }
    for thread in &target.threads {
        let stat = fs::read_to_string(format!("/proc/{}/task/{}/stat", target.pid, thread.tid))
            .context("Selected thread exited or became inaccessible; scope is incomplete")?;
        if start_ticks(&stat)? != thread.start_ticks {
            bail!("Selected TID lifetime changed");
        }
    }
    Ok(())
}

fn record_command(
    options: &ProfileOptions,
    target: &ProfileTarget,
    path: &std::path::Path,
) -> Command {
    let mut command = Command::new("perf");
    command
        .args([
            "record",
            "--no-inherit",
            "-m",
            "8",
            "-g",
            "--call-graph",
            "fp",
            "-o",
        ])
        .arg(path);
    match options.mode {
        ProfileMode::OnCpu => {
            command.args(["-e", "cpu-clock", "-F", "99", "-t"]).arg(
                target
                    .threads
                    .iter()
                    .map(|t| t.tid.to_string())
                    .collect::<Vec<_>>()
                    .join(","),
            );
        }
        ProfileMode::OffCpu => {
            let switch = target
                .threads
                .iter()
                .flat_map(|t| {
                    [
                        format!("prev_pid == {}", t.tid),
                        format!("next_pid == {}", t.tid),
                    ]
                })
                .collect::<Vec<_>>()
                .join(" || ");
            let wake = target
                .threads
                .iter()
                .map(|t| format!("pid == {}", t.tid))
                .collect::<Vec<_>>()
                .join(" || ");
            command
                .args(["-a", "-e", "sched:sched_switch", "--filter"])
                .arg(switch)
                .args(["-e", "sched:sched_wakeup", "--filter"])
                .arg(wake);
        }
    }
    command
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stdout(Stdio::null());
    command
}

#[cfg(unix)]
fn set_file_limit(command: &mut Command, bytes: u64) {
    use std::os::unix::process::CommandExt;
    // Only async-signal-safe libc calls between fork and exec.
    unsafe {
        command.pre_exec(move || {
            let limit = libc::rlimit {
                rlim_cur: bytes as libc::rlim_t,
                rlim_max: bytes as libc::rlim_t,
            };
            if libc::setrlimit(libc::RLIMIT_FSIZE, &limit) != 0 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
}

#[cfg(not(unix))]
fn set_file_limit(_: &mut Command, _: u64) {}

struct OwnedChild(Child);
impl Drop for OwnedChild {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn finish_child(child: &mut OwnedChild) -> Result<std::process::ExitStatus> {
    #[cfg(unix)]
    unsafe {
        if child.0.try_wait()?.is_none() && libc::kill(child.0.id() as i32, libc::SIGINT) != 0 {
            return Err(std::io::Error::last_os_error()).context("Interrupting owned perf");
        }
    }
    let deadline = Instant::now() + Duration::from_secs(2);
    while Instant::now() < deadline {
        if let Some(status) = child.0.try_wait()? {
            return Ok(status);
        }
        thread::sleep(Duration::from_millis(10));
    }
    child
        .0
        .kill()
        .context("Killing owned perf after shutdown deadline")?;
    child.0.wait().context("Reaping owned perf")
}

fn diagnostics(file: &mut fs::File, report: &mut ProfileReport) -> Result<()> {
    use std::io::{Seek, SeekFrom};
    file.seek(SeekFrom::Start(0))?;
    let mut bytes = Vec::new();
    file.take(16 * 1024).read_to_end(&mut bytes)?;
    for line in String::from_utf8_lossy(&bytes).lines() {
        report.diagnostic(line.to_string());
    }
    Ok(())
}

fn collect(
    mut child: OwnedChild,
    path: &std::path::Path,
    mut stderr: fs::File,
    shared: &Mutex<ProfileReport>,
    stop: &AtomicBool,
) -> Result<()> {
    let (options, target) = {
        let report = shared
            .lock()
            .map_err(|_| anyhow::anyhow!("profile report lock poisoned"))?;
        (report.options.clone(), report.target.clone())
    };
    let deadline = Instant::now() + Duration::from_millis(options.duration_ms);
    let mut identity_error = None;
    let mut natural_exit = false;
    let reason = loop {
        if child.0.try_wait()?.is_some() {
            natural_exit = true;
            break "perf_exited";
        }
        if stop.load(Ordering::Acquire) {
            break "user_stop";
        }
        if Instant::now() >= deadline {
            break "duration_limit";
        }
        if fs::metadata(path).is_ok_and(|m| m.len() >= options.max_output_bytes as u64) {
            break "output_limit";
        }
        if let Err(error) = verify(&target) {
            identity_error = Some(error);
            break "identity_changed";
        }
        thread::sleep(Duration::from_millis(20));
    };
    let status = finish_child(&mut child)?;
    let mut report = shared
        .lock()
        .map_err(|_| anyhow::anyhow!("profile report lock poisoned"))?;
    report.stop_reason = Some(reason.into());
    diagnostics(&mut stderr, &mut report)?;
    report.coverage.raw_bytes = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    report.coverage.output_limit_reached =
        report.coverage.raw_bytes >= options.max_output_bytes as u64;
    if let Some(error) = identity_error {
        report.state = ProfileState::Failed;
        report.diagnostic(format!("{error:#}"));
    }
    if let Err(error) = verify(&target) {
        report.state = ProfileState::Failed;
        report.diagnostic(format!("Final identity check: {error:#}"));
    }
    if natural_exit || (!status.success() && !report.coverage.output_limit_reached) {
        report.state = ProfileState::Failed;
        report.diagnostic(format!("perf record ended {status}; permissions, cpu-clock or scheduler tracepoints may be unavailable. No substitute measurement."));
    }
    if report.coverage.raw_bytes == 0 {
        bail!("perf produced no recording; inspect permissions/tool diagnostics");
    }
    drop(report);
    let decoded = tempfile::tempfile()?;
    let decode_stderr = tempfile::tempfile()?;
    let mut command = Command::new("perf");
    let fields = match options.mode {
        ProfileMode::OnCpu => "comm,pid,tid,time,event,ip,sym,dso",
        ProfileMode::OffCpu => "comm,pid,tid,time,event,trace,ip,sym,dso",
    };
    command
        .args([
            "script",
            "--ns",
            "--show-lost-events",
            "--max-stack",
            "64",
            "-F",
            fields,
            "-i",
        ])
        .arg(path)
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stdout(Stdio::from(decoded.try_clone()?))
        .stderr(Stdio::from(decode_stderr.try_clone()?));
    set_file_limit(&mut command, options.max_output_bytes as u64);
    let mut decoder = OwnedChild(command.spawn().context("Starting installed perf script")?);
    let decode_deadline = Instant::now() + Duration::from_secs(5);
    let decode_status = loop {
        if let Some(status) = decoder.0.try_wait()? {
            break status;
        }
        if Instant::now() >= decode_deadline {
            decoder.0.kill()?;
            decoder.0.wait()?;
            bail!("perf script exceeded the five-second decode deadline; recording is incomplete");
        }
        thread::sleep(Duration::from_millis(10));
    };
    let mut report = shared
        .lock()
        .map_err(|_| anyhow::anyhow!("profile report lock poisoned"))?;
    diagnostics(&mut { decode_stderr }, &mut report)?;
    let mut bytes = Vec::new();
    use std::io::{Seek, SeekFrom};
    let mut decoded = decoded;
    decoded.seek(SeekFrom::Start(0))?;
    decoded
        .take(options.max_output_bytes as u64)
        .read_to_end(&mut bytes)?;
    report.coverage.decoded_bytes = bytes.len();
    report.coverage.output_limit_reached |= bytes.len() >= options.max_output_bytes;
    if !decode_status.success() {
        report.state = ProfileState::Failed;
        report.diagnostic(format!(
            "perf script ended {decode_status}; decoded evidence may be incomplete"
        ));
    }
    parse::decode(&String::from_utf8_lossy(&bytes), &mut report);
    if report.stacks.is_empty() {
        report.diagnostic(
            "No complete weighted stacks observed; missing is not zero CPU or waiting.",
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn options_reject_commands_and_unbounded_capture() {
        let options = ProfileOptions {
            pid: 1,
            start_ticks: "2;echo".into(),
            mode: ProfileMode::OnCpu,
            duration_ms: 100,
            max_samples: 100,
            max_output_bytes: 65536,
        };
        assert!(options.validate().is_err());
        assert!(serde_json::from_value::<ProfileOptions>(serde_json::json!({
            "pid":1,"start_ticks":"2","mode":"on_cpu","duration_ms":100,"max_samples":100,"max_output_bytes":65536,"command":"sh"
        })).is_err());
    }
    #[test]
    fn fixed_commands_scope_scheduler_events() {
        let options = ProfileOptions {
            pid: 42,
            start_ticks: "10".into(),
            mode: ProfileMode::OffCpu,
            duration_ms: 100,
            max_samples: 100,
            max_output_bytes: 65536,
        };
        let target = ProfileTarget {
            pid: 42,
            start_ticks: "10".into(),
            pid_namespace: "pid:[1]".into(),
            threads: vec![ProfileThread {
                tid: 42,
                start_ticks: "10".into(),
            }],
        };
        let command = record_command(&options, &target, std::path::Path::new("/tmp/fixed.data"));
        let args = command
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect::<Vec<_>>();
        assert_eq!(command.get_program(), "perf");
        assert!(args.contains(&"prev_pid == 42 || next_pid == 42".into()));
        assert!(args.contains(&"pid == 42".into()));
        assert!(!args.contains(&"--".into()));
    }
    #[test]
    fn manager_empty_stop_is_explicit() {
        let manager = ProfileManager::new();
        assert!(manager.snapshot().unwrap().is_none());
        assert!(manager.stop().is_err());
    }
    #[cfg(not(target_os = "linux"))]
    #[test]
    fn live_capture_is_explicitly_unsupported_on_non_linux() {
        let manager = ProfileManager::new();
        let result = manager.start(ProfileOptions {
            pid: 42,
            start_ticks: "1".into(),
            mode: ProfileMode::OnCpu,
            duration_ms: 100,
            max_samples: 100,
            max_output_bytes: 65536,
        });
        assert!(result.unwrap_err().to_string().contains("requires Linux"));
        assert!(manager.snapshot().unwrap().is_none());
    }
    #[test]
    fn proc_stat_comm_parentheses_do_not_change_start_ticks() {
        let stat = format!("42 (a ) b) S {} 999 0", vec!["0"; 18].join(" "));
        assert_eq!(start_ticks(&stat).unwrap(), "999");
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn live_owned_workloads_permissions_identity_and_shutdown() {
        if std::env::var("LINUXSCOPE_LIVE_PROFILE_TESTS").as_deref() != Ok("1") {
            return;
        }
        for (mode, script) in [
            (ProfileMode::OnCpu, "while :; do :; done"),
            (ProfileMode::OffCpu, "while :; do sleep 0.01; done"),
        ] {
            let mut workload = OwnedChild(
                Command::new("sh")
                    .args(["-c", script])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .unwrap(),
            );
            let pid = workload.0.id();
            let ticks =
                start_ticks(&fs::read_to_string(format!("/proc/{pid}/stat")).unwrap()).unwrap();
            let mut options = ProfileOptions {
                pid,
                start_ticks: ticks,
                mode,
                duration_ms: 700,
                max_samples: 1000,
                max_output_bytes: 1024 * 1024,
            };
            let manager = ProfileManager::new();
            let mut stale = options.clone();
            stale.start_ticks = "0".into();
            assert!(manager.start(stale).is_err());
            match manager.start(options.clone()) {
                Ok(_) => {
                    thread::sleep(Duration::from_millis(150));
                    let report = manager.stop().unwrap();
                    assert_ne!(report.state, ProfileState::Running);
                    assert_eq!(manager.stop().unwrap().session_id, report.session_id);
                    assert!(report.coverage.raw_bytes <= options.max_output_bytes as u64);
                    assert!(report.coverage.samples <= options.max_samples);
                    assert!(
                        workload.0.try_wait().unwrap().is_none(),
                        "Stop must not kill the target"
                    );
                    println!(
                        "REAL {mode:?}: {:?}; stacks={}; coverage={:?}; diagnostics={:?}",
                        report.state,
                        report.stacks.len(),
                        report.coverage,
                        report.diagnostics
                    );
                    if report.state == ProfileState::Failed {
                        assert!(!report.diagnostics.is_empty());
                    } else if report.stacks.is_empty() {
                        assert!(!report.diagnostics.is_empty());
                    }
                }
                Err(error) => {
                    println!("REAL {mode:?} unavailable: {error:#}");
                    assert!(
                        format!("{error:#}").contains("perf")
                            || format!("{error:#}").contains("PID namespace")
                    );
                }
            }
            options.duration_ms = 300;
            let dropping = ProfileManager::new();
            if dropping.start(options).is_ok() {
                drop(dropping);
            }
            assert!(
                workload.0.try_wait().unwrap().is_none(),
                "Manager Drop must not kill target"
            );
        }
    }
}
