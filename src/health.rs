//! Bounded, read-only Linux observations and conservative, evidence-backed rules.
//! Coverage is per source/scope, never a global healthy verdict.
use anyhow::{Result, bail};
use serde::Serialize;
use std::{collections::BTreeMap, time::Duration};

#[path = "health_catalog.rs"]
mod catalog;
#[path = "health_collect.rs"]
mod collect;
#[path = "health_rules.rs"]
mod rules;
pub use catalog::{cases, concepts};

#[derive(Debug, Clone)]
pub struct HealthOptions {
    pub pid: Option<u32>,
    pub interval: Duration,
}

impl Default for HealthOptions {
    fn default() -> Self {
        Self {
            pid: None,
            interval: Duration::from_millis(200),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct HealthReport {
    pub schema_version: u32,
    pub captured_unix_ms: String,
    pub interval_ms: f64,
    pub target: Option<Target>,
    pub findings: Vec<Finding>,
    pub coverage: Vec<Coverage>,
    pub observations: Vec<Evidence>,
    pub limitations: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Target {
    pub pid: u32,
    pub start_ticks: String,
    pub pid_namespace: Option<String>,
    pub network_namespace: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Info,
    Warning,
    Critical,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CoverageStatus {
    Observed,
    Partial,
    Unknown,
    NotSelected,
    Denied,
    Unsupported,
}

#[derive(Debug, Serialize)]
pub struct Coverage {
    pub concept_id: String,
    pub status: CoverageStatus,
    pub scope: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Evidence {
    pub source: String,
    pub observed_unix_ms: String,
    pub interval_ms: Option<f64>,
    pub scope: String,
    pub values: BTreeMap<String, String>,
}

#[derive(Debug, Serialize)]
pub struct Finding {
    pub id: String,
    pub severity: Severity,
    pub concept_id: String,
    pub title: String,
    pub evidence: Vec<Evidence>,
    pub interpretation: String,
    pub hypotheses: Vec<String>,
    pub limitations: Vec<String>,
    pub next_steps: Vec<String>,
    pub do_not: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Concept {
    pub id: String,
    pub title: String,
    pub explanation: String,
    pub pitfalls: Vec<String>,
    pub safe_checks: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct GuidedCase {
    pub id: String,
    pub concept_id: String,
    pub symptom: String,
    pub evidence: Vec<String>,
    pub safe_checks: Vec<String>,
    pub interpretation: String,
    pub do_not: Vec<String>,
}

pub fn inspect(
    options: HealthOptions,
    trace: Option<&crate::tracing::TraceReport>,
) -> Result<HealthReport> {
    if !cfg!(target_os = "linux") {
        bail!(
            "health inspection requires Linux /proc; concepts() and cases() work on other platforms"
        );
    }
    crate::resource_io::interval(options.interval)?;
    if options
        .pid
        .is_some_and(|pid| pid == 0 || pid > i32::MAX as u32)
    {
        bail!("PID must be between 1 and {}", i32::MAX);
    }
    let mut report = collect::collect(options)?;
    report.findings = rules::evaluate(&report.observations);
    if let Some(trace) = trace {
        rules::trace_findings(&mut report, trace);
    }
    Ok(report)
}

pub(super) fn evidence(
    source: &str,
    at: &str,
    interval: Option<f64>,
    scope: &str,
    values: BTreeMap<String, String>,
) -> Evidence {
    Evidence {
        source: source.into(),
        observed_unix_ms: at.into(),
        interval_ms: interval,
        scope: scope.into(),
        values,
    }
}

pub(super) fn strings(values: &[&str]) -> Vec<String> {
    values.iter().map(|value| (*value).into()).collect()
}
