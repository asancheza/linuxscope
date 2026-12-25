//! Explicit, bounded investigation history. Health remains the sole measurement collector.
use crate::health::{self, HealthReport, Target};
use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    sync::{Arc, Condvar, Mutex},
    thread::{self, JoinHandle},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

const MAX_SAMPLES: usize = 60;
const MAX_METRICS: usize = 256;

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Symptom {
    FdLeak,
    MemoryGrowth,
    SlowProcess,
    CpuQuota,
    DiskFull,
    FailedConnection,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StartOptions {
    pub pid: u32,
    pub start_ticks: String,
    pub symptom: Symptom,
    pub periodic: Option<PeriodicOptions>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct PeriodicOptions {
    pub interval_ms: u64,
    pub duration_ms: u64,
    pub max_samples: usize,
}

impl PeriodicOptions {
    fn validate(&self) -> Result<()> {
        if !(1000..=60_000).contains(&self.interval_ms)
            || !(self.interval_ms..=600_000).contains(&self.duration_ms)
            || !(2..=MAX_SAMPLES).contains(&self.max_samples)
        {
            bail!(
                "Periodic history requires interval 1000..60000ms, duration interval..600000ms and 2..60 samples."
            );
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Identity {
    pub process: Target,
    pub boot_id: Option<String>,
    pub mount_namespace: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Metric {
    pub id: String,
    pub kind: String,
    pub key: String,
    pub scope: String,
    pub source: String,
    pub observed_unix_ms: String,
    pub interval_ms: Option<f64>,
    pub value: String,
    pub counter: bool,
    pub complete: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Sample {
    pub index: usize,
    pub captured_unix_ms: String,
    pub elapsed_ms: u64,
    pub metrics: Vec<Metric>,
    pub errors: Vec<ObservedError>,
    pub coverage: serde_json::Value,
    pub findings: serde_json::Value,
    pub limitations: Vec<String>,
    pub metrics_truncated: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ObservedError {
    pub errno: String,
    pub source_class: String,
    pub observed_unix_ms: String,
    pub trace_session_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Hypothesis {
    pub title: String,
    pub evidence_ids: Vec<String>,
    pub interpretation: String,
    pub next_verification: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Report {
    pub schema_version: u32,
    pub identity: Identity,
    pub symptom: Symptom,
    pub status: String,
    pub stop_reason: Option<String>,
    pub started_unix_ms: String,
    pub samples: Vec<Sample>,
    pub hypotheses: Vec<Hypothesis>,
    pub limits: serde_json::Value,
    pub periodic: Option<PeriodicOptions>,
}

struct Session {
    started: Instant,
    last_collection_started: Instant,
    collecting: bool,
    report: Report,
}

#[derive(Default)]
struct Core {
    session: Mutex<Option<Session>>,
    wake: Condvar,
}

#[derive(Default)]
pub struct InvestigationManager {
    core: Arc<Core>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl InvestigationManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn start(
        &self,
        options: StartOptions,
        trace: Option<&crate::tracing::TraceReport>,
    ) -> Result<Report> {
        if let Some(periodic) = &options.periodic {
            periodic.validate()?;
        }
        let mut worker = self
            .worker
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation worker lock poisoned"))?;
        {
            let mut guard = self
                .core
                .session
                .lock()
                .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
            if let Some(session) = guard.as_mut() {
                expire(session);
                if session.collecting {
                    bail!(
                        "Previous history collection is still finishing; wait before restarting."
                    );
                }
                if session.report.status == "active" {
                    bail!("Stop the active investigation before replacing its history.");
                }
            }
            self.core.wake.notify_all();
        }
        if let Some(previous) = worker.take() {
            previous
                .join()
                .map_err(|_| anyhow::anyhow!("investigation worker panicked"))?;
        }
        let started = Instant::now();
        let started_unix_ms = now()?;
        let identity_before = context(options.pid)?;
        let health = collect(options.pid, trace)?;
        let target = health
            .target
            .as_ref()
            .context("process evidence unavailable")?;
        if target.start_ticks != options.start_ticks || target.pid != options.pid {
            bail!("Selected process lifetime changed; investigation not started.");
        }
        let identity = Identity {
            process: target.clone(),
            boot_id: identity_before.0,
            mount_namespace: identity_before.1,
        };
        if context(options.pid)? != (identity.boot_id.clone(), identity.mount_namespace.clone()) {
            bail!("Boot or mount namespace changed during collection; sample discarded.");
        }
        let elapsed_ms = elapsed(started);
        if elapsed_ms >= options.periodic.as_ref().map_or(600000, |p| p.duration_ms) {
            bail!("Initial collection exceeded the history duration; no new record retained.");
        }
        let sample = project(health, 0, elapsed_ms)?;
        let report = Report {
            schema_version: 1,
            identity,
            symptom: options.symptom,
            status: "active".into(),
            stop_reason: None,
            started_unix_ms,
            hypotheses: hypotheses(options.symptom, &sample),
            samples: vec![sample],
            limits: serde_json::json!({
                "max_samples": options.periodic.as_ref().map_or(MAX_SAMPLES, |p| p.max_samples),
                "max_duration_ms": options.periodic.as_ref().map_or(600000, |p| p.duration_ms), "min_sample_spacing_ms": 1000,
                "max_metrics_per_sample": MAX_METRICS, "collection": "Manual by default; periodic sampling requires explicit Start opt-in. Monotonic schedule, missed slots skipped, no overlapping history collectors or dashboard-refresh samples. In-flight reads may finish after Stop but are discarded.",
                "comparison": "Same identity and exact source/scope/key only. Counter decreases are resets, not negative activity. Rates are the existing Health monotonic measurement windows, not rates inferred between snapshots."
            }),
            periodic: options.periodic,
        };
        let mut guard = self
            .core
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
        *guard = Some(Session {
            started,
            last_collection_started: started,
            collecting: false,
            report: report.clone(),
        });
        drop(guard);
        if let Some(periodic) = report.periodic.clone() {
            let core = Arc::clone(&self.core);
            let frozen_trace = trace.cloned();
            match thread::Builder::new()
                .name("linuxscope-history".into())
                .spawn(move || {
                    periodic_worker(core, started, periodic, frozen_trace);
                }) {
                Ok(handle) => *worker = Some(handle),
                Err(error) => {
                    drop(worker);
                    self.shutdown()?;
                    bail!("Unable to start periodic investigation worker: {error}");
                }
            }
        }
        Ok(report)
    }

    pub fn snapshot(&self) -> Result<Option<Report>> {
        let mut guard = self
            .core
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
        if let Some(session) = guard.as_mut() {
            expire(session);
        }
        self.core.wake.notify_all();
        Ok(guard.as_ref().map(|session| session.report.clone()))
    }

    pub fn sample(&self, trace: Option<&crate::tracing::TraceReport>) -> Result<Report> {
        sample_core(&self.core, trace, false)
    }

    pub fn stop(&self) -> Result<Report> {
        let mut guard = self
            .core
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
        let session = guard.as_mut().context("No investigation to stop.")?;
        expire(session);
        if session.report.status == "active" {
            session.report.status = "stopped".into();
            session.report.stop_reason = Some(
                "Stopped explicitly; pending schedule cancelled and in-flight results discarded."
                    .into(),
            );
        }
        self.core.wake.notify_all();
        Ok(session.report.clone())
    }

    pub fn shutdown(&self) -> Result<()> {
        let mut worker = self
            .worker
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation worker lock poisoned"))?;
        {
            let mut guard = self
                .core
                .session
                .lock()
                .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
            if let Some(session) = guard.as_mut()
                && session.report.status == "active"
            {
                session.report.status = "stopped".into();
                session.report.stop_reason = Some("Server shutdown; sampling cancelled.".into());
            }
            self.core.wake.notify_all();
        }
        if let Some(handle) = worker.take() {
            handle
                .join()
                .map_err(|_| anyhow::anyhow!("investigation worker panicked"))?;
        }
        Ok(())
    }

    pub fn export(&self) -> Result<serde_json::Value> {
        let report = self.snapshot()?.context("No investigation to export.")?;
        Ok(redacted_export(&report))
    }
}

impl Drop for InvestigationManager {
    fn drop(&mut self) {
        if let Err(error) = self.shutdown() {
            eprintln!("Investigation shutdown failed: {error:#}");
        }
    }
}

fn sample_core(
    core: &Core,
    trace: Option<&crate::tracing::TraceReport>,
    periodic: bool,
) -> Result<Report> {
    let mut guard = core
        .session
        .lock()
        .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
    let session = guard.as_mut().context("Start an investigation first.")?;
    expire(session);
    if session.report.status != "active" {
        bail!("Investigation stopped; start a new bounded history explicitly.");
    }
    if session.report.periodic.is_some() != periodic {
        bail!("Periodic history owns its sampling schedule; manual Sample is disabled.");
    }
    if session.collecting {
        bail!("A history collection is already in flight.");
    }
    let too_soon = if periodic {
        session.last_collection_started.elapsed() < Duration::from_millis(1000)
    } else {
        elapsed(session.started).saturating_sub(
            session
                .report
                .samples
                .last()
                .context("missing baseline")?
                .elapsed_ms,
        ) < 1000
    };
    if too_soon {
        bail!("Wait at least one second between retained samples.");
    }
    session.collecting = true;
    session.last_collection_started = Instant::now();
    let started = session.started;
    let expected = session.report.identity.clone();
    let index = session.report.samples.len();
    drop(guard);
    let collected = (|| {
        let pid = expected.process.pid;
        let before = context(pid)?;
        if before != (expected.boot_id.clone(), expected.mount_namespace.clone()) {
            bail!("Boot or mount namespace changed before collection; sample discarded.");
        }
        let health = collect(pid, trace)?;
        let after = context(pid)?;
        let identity = Identity {
            process: health
                .target
                .as_ref()
                .context("process evidence unavailable")?
                .clone(),
            boot_id: after.0,
            mount_namespace: after.1,
        };
        if identity != expected {
            bail!("Process lifetime, boot or namespace changed; sample discarded.");
        }
        let sample = project(health, index, elapsed(started))?;
        Ok::<_, anyhow::Error>(sample)
    })();
    let mut guard = core
        .session
        .lock()
        .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
    let session = guard
        .as_mut()
        .context("Investigation no longer retained.")?;
    session.collecting = false;
    expire(session);
    if session.report.status != "active" {
        bail!("Investigation stopped during collection; result discarded.");
    }
    match collected {
        Ok(sample) => {
            session.report.hypotheses = hypotheses(session.report.symptom, &sample);
            session.report.samples.push(sample);
            expire(session);
            Ok(session.report.clone())
        }
        Err(error) => {
            session.report.status = "stopped".into();
            session.report.stop_reason =
                Some(format!("Collection failed; no sample retained: {error:#}"));
            Err(error)
        }
    }
}

fn periodic_worker(
    core: Arc<Core>,
    started: Instant,
    options: PeriodicOptions,
    trace: Option<crate::tracing::TraceReport>,
) {
    let period = Duration::from_millis(options.interval_ms);
    let mut next = started + period;
    loop {
        let Ok(mut guard) = core.session.lock() else {
            eprintln!("Investigation worker lock poisoned");
            return;
        };
        let Some(session) = guard.as_mut() else {
            return;
        };
        expire(session);
        if session.report.status != "active" {
            return;
        }
        let deadline = started + Duration::from_millis(options.duration_ms);
        let wait = next.min(deadline).saturating_duration_since(Instant::now());
        if !wait.is_zero() {
            match core.wake.wait_timeout(guard, wait) {
                Ok(_) => continue,
                Err(_) => {
                    eprintln!("Investigation scheduling lock poisoned");
                    return;
                }
            }
        }
        drop(guard);
        if let Err(error) = sample_core(&core, trace.as_ref(), true) {
            // A stopped/expired record is expected; other failures are retained by sample_core.
            if let Ok(mut guard) = core.session.lock()
                && let Some(session) = guard.as_mut()
                && session.report.status == "active"
            {
                session.report.status = "stopped".into();
                session.report.stop_reason = Some(format!("Periodic collection failed: {error:#}"));
            }
            return;
        }
        next = next_slot(next, period, Instant::now());
    }
}

fn next_slot(previous: Instant, period: Duration, now: Instant) -> Instant {
    let mut next = previous + period;
    while next <= now {
        next += period;
    }
    next
}

fn now() -> Result<String> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)?
        .as_millis()
        .to_string())
}

fn elapsed(start: Instant) -> u64 {
    start.elapsed().as_millis().min(u128::from(u64::MAX)) as u64
}

fn expire(session: &mut Session) {
    if session.report.status == "active"
        && (session.report.samples.len()
            >= session
                .report
                .periodic
                .as_ref()
                .map_or(MAX_SAMPLES, |p| p.max_samples)
            || elapsed(session.started)
                >= session
                    .report
                    .periodic
                    .as_ref()
                    .map_or(600_000, |p| p.duration_ms))
    {
        session.report.status = "stopped".into();
        session.report.stop_reason = Some("Configured sample count or duration reached.".into());
    }
}

fn context(pid: u32) -> Result<(Option<String>, Option<String>)> {
    if !cfg!(target_os = "linux") {
        bail!("Investigation collection requires Linux; the demo is illustrative only.");
    }
    let boot = match crate::resource_io::read_bounded(
        std::path::Path::new("/proc/sys/kernel/random/boot_id"),
        128,
    ) {
        Ok(value) => Some(value.trim().into()),
        Err(error)
            if error.downcast_ref::<std::io::Error>().is_some_and(|e| {
                matches!(
                    e.kind(),
                    std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::NotFound
                )
            }) =>
        {
            None
        }
        Err(error) => return Err(error),
    };
    let mount = match std::fs::read_link(format!("/proc/{pid}/ns/mnt")) {
        Ok(value) => Some(value.to_string_lossy().into_owned()),
        Err(error) if matches!(error.kind(), std::io::ErrorKind::PermissionDenied) => None,
        Err(error) => return Err(error.into()),
    };
    Ok((boot, mount))
}

fn collect(pid: u32, trace: Option<&crate::tracing::TraceReport>) -> Result<HealthReport> {
    health::inspect(
        health::HealthOptions {
            pid: Some(pid),
            interval: Duration::from_millis(200),
        },
        trace,
    )
}

fn allowed(kind: &str, key: &str) -> bool {
    match kind {
        "process-fds" => matches!(
            key,
            "count" | "soft_limit" | "socket_candidate_fds" | "unlinked_regular_fds"
        ),
        "process-context" => matches!(
            key,
            "VmRSS" | "RssAnon" | "RssFile" | "RssShmem" | "VmSwap" | "VmSize"
        ),
        "process-sample" => matches!(
            key,
            "minor_faults"
                | "major_faults"
                | "cpu_ticks"
                | "cpu_percent_one_logical_cpu"
                | "minor_faults_per_second"
                | "major_faults_per_second"
        ),
        "cpu-cgroup" => matches!(
            key,
            "cpu.stat.nr_periods"
                | "cpu.stat.nr_throttled"
                | "cpu.stat.throttled_usec"
                | "cpu.stat.usage_usec"
                | "cpu.stat.nr_throttled_delta"
                | "cpu.stat.throttled_usec_delta"
        ),
        "memory-cgroup" => matches!(
            key,
            "memory.current"
                | "memory.max"
                | "memory.high"
                | "memory.events.oom"
                | "memory.events.oom_kill"
        ),
        "pressure" => matches!(
            key,
            "some_avg10"
                | "full_avg10"
                | "some_total_us"
                | "full_total_us"
                | "some_total_us_delta"
                | "full_total_us_delta"
        ),
        "filesystem" => matches!(
            key,
            "total_bytes" | "free_bytes" | "available_bytes" | "total_inodes" | "free_inodes"
        ),
        "tcp" => matches!(
            key,
            "time_wait" | "close_wait" | "established" | "listen" | "other"
        ),
        _ => false,
    }
}

fn counter(key: &str) -> bool {
    matches!(
        key,
        "minor_faults"
            | "major_faults"
            | "cpu_ticks"
            | "some_total_us"
            | "full_total_us"
            | "memory.events.oom"
            | "memory.events.oom_kill"
    ) || key.starts_with("cpu.stat.") && !key.ends_with("_delta")
}

fn project(report: HealthReport, index: usize, elapsed_ms: u64) -> Result<Sample> {
    let mut metrics = Vec::new();
    let mut truncated = false;
    let errors = report
        .observations
        .iter()
        .filter_map(|evidence| {
            let errno = evidence.values.get("errno")?;
            if !matches!(
                errno.as_str(),
                "ENOSPC"
                    | "EDQUOT"
                    | "EMFILE"
                    | "ENFILE"
                    | "EACCES"
                    | "EPERM"
                    | "EROFS"
                    | "ECONNREFUSED"
                    | "ETIMEDOUT"
                    | "ENETUNREACH"
                    | "EHOSTUNREACH"
                    | "EADDRNOTAVAIL"
            ) {
                return None;
            }
            let kind = evidence.values.get("kind")?;
            let source_class = match kind.as_str() {
                "trace-errno" => "historical_matching_trace",
                "errno" => "collector_read_not_application",
                _ => return None,
            };
            Some(ObservedError {
                errno: errno.clone(),
                source_class: source_class.into(),
                observed_unix_ms: evidence.observed_unix_ms.clone(),
                trace_session_id: evidence
                    .values
                    .get("trace_session_id")
                    .filter(|value| value.parse::<u64>().is_ok())
                    .cloned(),
            })
        })
        .take(32)
        .collect();
    for evidence in &report.observations {
        let kind = evidence
            .values
            .get("kind")
            .map(String::as_str)
            .unwrap_or("");
        let complete = evidence
            .values
            .get("truncated")
            .is_none_or(|value| value == "false")
            && evidence
                .values
                .get("metadata_unknown")
                .is_none_or(|value| value == "0")
            && !(matches!(kind, "cpu-cgroup" | "memory-cgroup" | "pressure")
                && report.coverage.iter().any(|coverage| {
                    coverage.scope == evidence.scope
                        && coverage.status != health::CoverageStatus::Observed
                }));
        let mut values = evidence.values.clone();
        if kind == "cpu-cgroup"
            && let Some(max) = evidence.values.get("cpu.max")
        {
            let fields: Vec<_> = max.split_whitespace().collect();
            if fields.len() == 2 {
                values.insert("quota_us".into(), fields[0].into());
                values.insert("period_us".into(), fields[1].into());
            }
        }
        for (key, raw) in &values {
            let value = if kind == "process-context" {
                raw.strip_suffix(" kB")
                    .and_then(|n| n.trim().parse::<u64>().ok())
                    .and_then(|n| n.checked_mul(1024))
                    .map(|n| n.to_string())
            } else {
                Some(raw.clone())
            };
            let Some(value) = value else { continue };
            if !(allowed(kind, key)
                || kind == "cpu-cgroup" && matches!(key.as_str(), "quota_us" | "period_us"))
                || !value.parse::<f64>().is_ok_and(f64::is_finite)
            {
                continue;
            }
            if metrics.len() == MAX_METRICS {
                truncated = true;
                continue;
            }
            metrics.push(Metric {
                id: format!("{}\n{}\n{kind}\n{key}", evidence.source, evidence.scope),
                kind: kind.into(),
                key: key.clone(),
                scope: evidence.scope.clone(),
                source: evidence.source.clone(),
                observed_unix_ms: evidence.observed_unix_ms.clone(),
                interval_ms: evidence.interval_ms,
                value,
                counter: counter(key),
                complete,
            });
        }
    }
    Ok(Sample {
        index,
        captured_unix_ms: report.captured_unix_ms,
        elapsed_ms,
        metrics,
        errors,
        coverage: serde_json::to_value(report.coverage)?,
        findings: serde_json::to_value(report.findings.into_iter().take(30).collect::<Vec<_>>())?,
        limitations: report.limitations,
        metrics_truncated: truncated,
    })
}

fn hypotheses(symptom: Symptom, sample: &Sample) -> Vec<Hypothesis> {
    let cases: &[(&str, &[&str], &str, &str)] = match symptom {
        Symptom::FdLeak => &[(
            "Descriptors retained across comparable workload windows",
            &["process-fds"],
            "A rising observed FD count is consistent with retention, not proof of a leak. Bounded/denied enumeration cannot establish the full count; pooling and workload changes can explain growth.",
            "Sample before and after the same request batch and an idle cleanup interval; inspect descriptor types and the soft limit. Confirm EMFILE from an actual application error before attributing failure.",
        )],
        Symptom::MemoryGrowth => &[(
            "Resident or cgroup memory grows with workload",
            &["process-context", "memory-cgroup", "process-sample"],
            "RSS growth is not an allocation-leak diagnosis; caches, shared pages and workload can grow. Fault counters record events, not bytes. Cgroup usage includes other tasks.",
            "Compare equivalent workload and idle windows; inspect Memory RSS/PSS/mappings and cgroup events. Use an allocation profiler to distinguish unreachable allocations from expected retention.",
        )],
        Symptom::CpuQuota => &[(
            "Cgroup throttling may restrict CPU service",
            &["cpu-cgroup", "process-sample", "pressure"],
            "Increasing nr_throttled confirms cgroup throttling during that counter interval, not exclusive PID attribution or the complete effective ancestor quota. CPU percentage uses one logical CPU as 100%.",
            "Compare bounded throttling deltas with CPU demand, cpu.max and ancestor restrictions in Threads & CPU; verify latency changes under an equivalent workload without changing host limits.",
        )],
        Symptom::SlowProcess => &[
            (
                "CPU demand, throttling or stalled work",
                &["process-sample", "cpu-cgroup", "pressure"],
                "Low CPU does not prove I/O or lock waiting; PSI is scoped stall evidence, not a task stack or cause.",
                "Compare CPU/fault windows, Threads scheduler evidence and explicit on/off-CPU profiling; correlate latency timestamps with measured stacks rather than inferring a blocking resource.",
            ),
            (
                "Memory pressure or working-set changes",
                &["process-context", "memory-cgroup"],
                "Resident growth and cgroup events are candidates; neither proves they caused a slow request.",
                "Inspect memory events/PSI and mappings, then align workload latency and pressure windows.",
            ),
        ],
        Symptom::DiskFull => &[(
            "Visible filesystem block or inode headroom",
            &["filesystem", "process-fds"],
            "Filesystem availability is collector mount-namespace context, not necessarily the application's mount. Free bytes differ from user-available bytes; quota and deleted-open files remain independent hypotheses.",
            "Use Storage to match the failing path and mount namespace; compare bytes and inodes, inspect actual ENOSPC/EDQUOT and open-deleted descriptors. Do not delete files or assume quotas are absent.",
        )],
        Symptom::FailedConnection => &[(
            "Socket lifecycle or namespace-wide connection pressure",
            &["tcp", "process-fds"],
            "TCP states describe selected network namespace, not exclusive process ownership. TIME_WAIT alone is not failure; absent rows are not missing-packet proof.",
            "Obtain the actual application errno and timestamp; inspect selected socket endpoints, resolver/NSS and routes/MTU in the correct namespace. Start bounded packet capture explicitly if needed; no DNS query or connection probe runs here.",
        )],
    };
    cases
        .iter()
        .map(|(title, kinds, interpretation, next)| Hypothesis {
            title: (*title).into(),
            evidence_ids: sample
                .metrics
                .iter()
                .filter(|metric| kinds.contains(&metric.kind.as_str()))
                .map(|metric| metric.id.clone())
                .collect(),
            interpretation: (*interpretation).into(),
            next_verification: (*next).into(),
        })
        .collect()
}

// Construct an allowlisted artifact, never serialize arbitrary context, terminal state or raw evidence.
pub fn redacted_export(report: &Report) -> serde_json::Value {
    let mut aliases = BTreeMap::new();
    for sample in &report.samples {
        for metric in &sample.metrics {
            let next = format!("metric-{}", aliases.len() + 1);
            aliases.entry(metric.id.clone()).or_insert(next);
        }
    }
    serde_json::json!({
        "schema_version": 1, "type": "linuxscope-investigation", "redaction": {
            "default": true, "excluded": ["terminal content", "tokens", "commands", "environment", "paths", "hostnames", "addresses", "raw traces", "raw findings and coverage details"],
            "note": "Numeric allowlist and generated hypotheses only. PID/start, boot and namespace IDs retained for lifetime correlation; review these identifiers before sharing."
        },
        "identity": report.identity, "symptom": report.symptom, "status": report.status,
        "started_unix_ms": report.started_unix_ms, "limits": report.limits,
        "periodic": report.periodic,
        "stopped": report.stop_reason.is_some(),
        "samples": report.samples.iter().map(|sample| serde_json::json!({
            "index": sample.index, "captured_unix_ms": sample.captured_unix_ms, "elapsed_ms": sample.elapsed_ms,
            "metrics_truncated": sample.metrics_truncated,
            "errors": sample.errors,
            "metrics": sample.metrics.iter().map(|metric| serde_json::json!({
                "id": aliases[&metric.id], "kind": metric.kind, "key": metric.key,
                "observed_unix_ms": metric.observed_unix_ms, "interval_ms": metric.interval_ms,
                "value": metric.value, "counter": metric.counter, "complete": metric.complete
            })).collect::<Vec<_>>(),
            "coverage": sample.coverage.as_array().into_iter().flatten().map(|item| serde_json::json!({
                "concept_id": item["concept_id"], "status": item["status"]
            })).collect::<Vec<_>>()
        })).collect::<Vec<_>>(),
        "hypotheses": report.hypotheses.iter().map(|hypothesis| serde_json::json!({
            "title": hypothesis.title, "interpretation": hypothesis.interpretation, "next_verification": hypothesis.next_verification,
            "evidence_ids": hypothesis.evidence_ids.iter().filter_map(|id| aliases.get(id)).collect::<Vec<_>>()
        })).collect::<Vec<_>>()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::health::{Coverage, CoverageStatus, Evidence};

    fn fixture() -> Sample {
        project(
            HealthReport {
                schema_version: 1,
                captured_unix_ms: "123".into(),
                interval_ms: 200.0,
                target: None,
                findings: vec![],
                limitations: vec![],
                coverage: vec![Coverage {
                    concept_id: "fd-ofd".into(),
                    status: CoverageStatus::Partial,
                    scope: "/private/secret".into(),
                    detail: "token=secret".into(),
                }],
                observations: vec![
                    Evidence {
                        source: "/private/secret".into(),
                        observed_unix_ms: "123".into(),
                        interval_ms: None,
                        scope: "host-secret".into(),
                        values: [
                            ("kind".into(), "process-fds".into()),
                            ("count".into(), "1024".into()),
                            ("truncated".into(), "true".into()),
                            ("token".into(), "secret".into()),
                        ]
                        .into(),
                    },
                    Evidence {
                        source: "secret trace".into(),
                        observed_unix_ms: "111".into(),
                        interval_ms: None,
                        scope: "secret-host".into(),
                        values: [
                            ("kind".into(), "trace-errno".into()),
                            ("errno".into(), "ECONNREFUSED".into()),
                            ("trace_session_id".into(), "7".into()),
                        ]
                        .into(),
                    },
                ],
            },
            0,
            0,
        )
        .unwrap()
    }

    #[test]
    fn projection_keeps_partial_counts_and_export_omits_sensitive_context() {
        let sample = fixture();
        assert_eq!(sample.metrics.len(), 1);
        assert!(!sample.metrics[0].complete);
        let report = Report {
            schema_version: 1,
            identity: Identity {
                process: Target {
                    pid: 1,
                    start_ticks: "9007199254740993".into(),
                    pid_namespace: None,
                    network_namespace: None,
                },
                boot_id: None,
                mount_namespace: None,
            },
            symptom: Symptom::FdLeak,
            status: "stopped".into(),
            stop_reason: Some("secret error path".into()),
            started_unix_ms: "123".into(),
            hypotheses: hypotheses(Symptom::FdLeak, &sample),
            samples: vec![sample],
            limits: serde_json::json!({}),
            periodic: None,
        };
        let exported = redacted_export(&report);
        let json = exported.to_string();
        assert!(!json.contains("secret"));
        assert_eq!(
            exported["identity"]["process"]["start_ticks"],
            "9007199254740993"
        );
        assert_eq!(exported["hypotheses"][0]["evidence_ids"][0], "metric-1");
        assert_eq!(exported["samples"][0]["coverage"][0]["status"], "partial");
        assert_eq!(exported["samples"][0]["errors"][0]["errno"], "ECONNREFUSED");
        assert_eq!(
            exported["samples"][0]["errors"][0]["observed_unix_ms"],
            "111"
        );
        assert_eq!(
            exported["samples"][0]["errors"][0]["source_class"],
            "historical_matching_trace"
        );
    }

    #[test]
    fn history_expires_without_sampling_and_cannot_collect_before_start() {
        let manager = InvestigationManager::new();
        assert!(manager.sample(None).is_err());
        assert!(manager.export().is_err());
        let sample = fixture();
        let mut session = Session {
            started: Instant::now() - Duration::from_secs(601),
            last_collection_started: Instant::now(),
            collecting: false,
            report: Report {
                schema_version: 1,
                identity: Identity {
                    process: Target {
                        pid: 1,
                        start_ticks: "1".into(),
                        pid_namespace: None,
                        network_namespace: None,
                    },
                    boot_id: None,
                    mount_namespace: None,
                },
                symptom: Symptom::DiskFull,
                status: "active".into(),
                stop_reason: None,
                started_unix_ms: "1".into(),
                samples: vec![sample],
                hypotheses: vec![],
                limits: serde_json::json!({}),
                periodic: None,
            },
        };
        expire(&mut session);
        assert_eq!(session.report.status, "stopped");
    }

    #[test]
    fn periodic_bounds_and_missed_slots_are_exact() {
        for (interval_ms, duration_ms, max_samples) in [
            (999, 2000, 2),
            (60001, 60001, 2),
            (1000, 999, 2),
            (1000, 600001, 2),
            (1000, 2000, 1),
            (1000, 2000, 61),
        ] {
            assert!(
                PeriodicOptions {
                    interval_ms,
                    duration_ms,
                    max_samples
                }
                .validate()
                .is_err()
            );
        }
        PeriodicOptions {
            interval_ms: 1000,
            duration_ms: 600000,
            max_samples: 60,
        }
        .validate()
        .unwrap();
        let now = Instant::now();
        assert_eq!(
            next_slot(
                now,
                Duration::from_secs(1),
                now + Duration::from_millis(3400)
            ),
            now + Duration::from_secs(4)
        );
        assert_eq!(
            next_slot(now, Duration::from_secs(1), now + Duration::from_secs(3)),
            now + Duration::from_secs(4)
        );
    }

    #[test]
    fn stop_and_shutdown_cancel_waiting_worker_without_collection() {
        let manager = InvestigationManager::new();
        let started = Instant::now();
        let periodic = PeriodicOptions {
            interval_ms: 60000,
            duration_ms: 600000,
            max_samples: 3,
        };
        let report = Report {
            schema_version: 1,
            identity: Identity {
                process: Target {
                    pid: 1,
                    start_ticks: "1".into(),
                    pid_namespace: None,
                    network_namespace: None,
                },
                boot_id: None,
                mount_namespace: None,
            },
            symptom: Symptom::FdLeak,
            status: "active".into(),
            stop_reason: None,
            started_unix_ms: "1".into(),
            samples: vec![fixture()],
            hypotheses: vec![],
            limits: serde_json::json!({}),
            periodic: Some(periodic.clone()),
        };
        *manager.core.session.lock().unwrap() = Some(Session {
            started,
            last_collection_started: started,
            collecting: false,
            report,
        });
        assert!(
            manager
                .sample(None)
                .unwrap_err()
                .to_string()
                .contains("Periodic history")
        );
        let core = Arc::clone(&manager.core);
        *manager.worker.lock().unwrap() = Some(thread::spawn(move || {
            periodic_worker(core, started, periodic, None)
        }));
        assert_eq!(manager.stop().unwrap().samples.len(), 1);
        manager.shutdown().unwrap();
        assert!(started.elapsed() < Duration::from_secs(1));
        let mut guard = manager.core.session.lock().unwrap();
        let session = guard.as_mut().unwrap();
        session.report.status = "active".into();
        session.report.periodic = None;
        session.collecting = true;
        drop(guard);
        assert!(
            manager
                .sample(None)
                .unwrap_err()
                .to_string()
                .contains("in flight")
        );
        manager.shutdown().unwrap();
        assert_eq!(manager.snapshot().unwrap().unwrap().samples.len(), 1);
    }
}
