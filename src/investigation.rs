//! Explicit, bounded investigation history. Health remains the sole measurement collector.
use crate::health::{self, HealthReport, Target};
use anyhow::{Context, Result, bail};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    sync::Mutex,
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
}

struct Session {
    started: Instant,
    report: Report,
}

#[derive(Default)]
pub struct InvestigationManager {
    session: Mutex<Option<Session>>,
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
        let mut guard = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
        if let Some(session) = guard.as_mut() {
            expire(session);
            if session.report.status == "active" {
                bail!("Stop the active investigation before replacing its history.");
            }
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
        let sample = project(health, 0, elapsed(started))?;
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
                "max_samples": MAX_SAMPLES, "max_duration_ms": 600000, "min_sample_spacing_ms": 1000,
                "max_metrics_per_sample": MAX_METRICS, "collection": "Explicit Start and Sample only; no background thread or persistent database.",
                "comparison": "Same identity and exact source/scope/key only. Counter decreases are resets, not negative activity. Rates are the existing Health monotonic measurement windows, not rates inferred between snapshots."
            }),
        };
        *guard = Some(Session {
            started,
            report: report.clone(),
        });
        Ok(report)
    }

    pub fn snapshot(&self) -> Result<Option<Report>> {
        let mut guard = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
        if let Some(session) = guard.as_mut() {
            expire(session);
        }
        Ok(guard.as_ref().map(|session| session.report.clone()))
    }

    pub fn sample(&self, trace: Option<&crate::tracing::TraceReport>) -> Result<Report> {
        let mut guard = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
        let session = guard.as_mut().context("Start an investigation first.")?;
        expire(session);
        if session.report.status != "active" {
            bail!("Investigation stopped; start a new bounded history explicitly.");
        }
        if elapsed(session.started)
            - session
                .report
                .samples
                .last()
                .context("missing baseline")?
                .elapsed_ms
            < 1000
        {
            bail!("Wait at least one second between retained samples.");
        }
        let collected = (|| {
            let pid = session.report.identity.process.pid;
            let before = context(pid)?;
            if before
                != (
                    session.report.identity.boot_id.clone(),
                    session.report.identity.mount_namespace.clone(),
                )
            {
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
            if identity != session.report.identity {
                bail!("Process lifetime, boot or namespace changed; sample discarded.");
            }
            let sample = project(
                health,
                session.report.samples.len(),
                elapsed(session.started),
            )?;
            Ok::<_, anyhow::Error>(sample)
        })();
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

    pub fn stop(&self) -> Result<Report> {
        let mut guard = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("investigation lock poisoned"))?;
        let session = guard.as_mut().context("No investigation to stop.")?;
        expire(session);
        if session.report.status == "active" {
            session.report.status = "stopped".into();
            session.report.stop_reason = Some("Stopped explicitly.".into());
        }
        Ok(session.report.clone())
    }

    pub fn export(&self) -> Result<serde_json::Value> {
        let report = self.snapshot()?.context("No investigation to export.")?;
        Ok(redacted_export(&report))
    }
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
        && (session.report.samples.len() >= MAX_SAMPLES || elapsed(session.started) >= 600_000)
    {
        session.report.status = "stopped".into();
        session.report.stop_reason =
            Some("Bounded sample count or ten-minute duration reached.".into());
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
            },
        };
        expire(&mut session);
        assert_eq!(session.report.status, "stopped");
    }
}
