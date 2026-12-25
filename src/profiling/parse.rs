use super::{ProfileMode, ProfileReport, StackWeight};
use std::collections::{BTreeMap, HashMap, HashSet};

struct Record {
    tid: u32,
    at: u64,
    event: String,
    trace: String,
    frames: Vec<String>,
}

struct Waiting {
    out: u64,
    wake: Option<u64>,
    runnable: bool,
    frames: Vec<String>,
}

fn timestamp(value: &str) -> Option<u64> {
    let (seconds, fraction) = value.trim_end_matches(':').split_once('.')?;
    if fraction.len() > 9 || fraction.is_empty() || !fraction.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    seconds
        .parse::<u64>()
        .ok()?
        .checked_mul(1_000_000_000)?
        .checked_add(
            fraction
                .parse::<u64>()
                .ok()?
                .checked_mul(10u64.pow(9 - fraction.len() as u32))?,
        )
}

fn header(line: &str) -> Option<Record> {
    for event in ["cpu-clock:", "sched:sched_switch:", "sched:sched_wakeup:"] {
        if let Some((prefix, rest)) = line.split_once(event) {
            let mut fields = prefix.split_whitespace().rev();
            let at = timestamp(fields.next()?)?;
            let identity = fields.next()?;
            let tid = identity.rsplit('/').next()?.parse().ok()?;
            return Some(Record {
                tid,
                at,
                event: event.trim_end_matches(':').into(),
                trace: rest.trim().into(),
                frames: vec![],
            });
        }
    }
    None
}

fn frame(line: &str) -> Option<String> {
    let trimmed = line.trim();
    let (address, symbol) = trimmed.split_once(char::is_whitespace)?;
    if address.is_empty() || !address.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let symbol = symbol.trim();
    if symbol.is_empty() {
        return Some(format!("[unresolved 0x{address}]"));
    }
    Some(
        if symbol.starts_with("[unknown]") || symbol.starts_with("0x") {
            format!("[unresolved 0x{address}] {symbol}")
        } else {
            symbol.to_string()
        },
    )
}

fn number(trace: &str, name: &str) -> Option<u32> {
    trace
        .split_whitespace()
        .find_map(|field| field.strip_prefix(name)?.parse().ok())
}

fn state(trace: &str) -> Option<&str> {
    trace
        .split_whitespace()
        .find_map(|field| field.strip_prefix("prev_state="))
}

fn add(
    weights: &mut BTreeMap<(String, Vec<String>), (u64, usize)>,
    category: &str,
    frames: &[String],
    weight: u64,
) {
    if weight == 0 {
        return;
    }
    let entry = weights
        .entry((category.into(), frames.to_vec()))
        .or_default();
    entry.0 = entry.0.saturating_add(weight);
    entry.1 += 1;
}

fn process(
    mut record: Record,
    report: &mut ProfileReport,
    selected: &HashSet<u32>,
    pending: &mut HashMap<u32, Waiting>,
    weights: &mut BTreeMap<(String, Vec<String>), (u64, usize)>,
    last: &mut Option<u64>,
) {
    report.coverage.samples += 1;
    if last.is_some_and(|at| record.at < at) {
        report.coverage.unparsed_records += 1;
        report.coverage.incomplete_intervals += pending.len();
        pending.clear();
        report.diagnostic(
            "Non-monotonic scheduler/sample timestamps; no interval bridged across this record.",
        );
        return;
    }
    *last = Some(record.at);
    record.frames.reverse();
    if record.frames.is_empty() {
        report.coverage.missing_stacks += 1;
        record.frames.push("[stack unavailable]".into());
    }
    report.coverage.unresolved_frames += record
        .frames
        .iter()
        .filter(|s| s.contains("[unresolved") || s.contains("[unknown]"))
        .count();
    match report.mode {
        ProfileMode::OnCpu => {
            if record.event == "cpu-clock" && selected.contains(&record.tid) {
                add(weights, "on_cpu", &record.frames, 1);
            } else {
                report.coverage.unparsed_records += 1;
            }
        }
        ProfileMode::OffCpu => {
            report.coverage.scheduler_events += 1;
            if record.event == "sched:sched_wakeup" {
                let Some(tid) = number(&record.trace, "pid=") else {
                    report.coverage.unparsed_records += 1;
                    report.coverage.incomplete_intervals += pending.len();
                    pending.clear();
                    return;
                };
                if number(&record.trace, "success=").is_some_and(|success| success != 1) {
                    return;
                }
                if let Some(wait) = pending.get_mut(&tid)
                    && !wait.runnable
                    && wait.wake.is_none()
                    && record.at >= wait.out
                {
                    wait.wake = Some(record.at);
                }
            } else if record.event == "sched:sched_switch" {
                let (Some(prev), Some(next), Some(prev_state)) = (
                    number(&record.trace, "prev_pid="),
                    number(&record.trace, "next_pid="),
                    state(&record.trace),
                ) else {
                    report.coverage.unparsed_records += 1;
                    report.coverage.incomplete_intervals += pending.len();
                    pending.clear();
                    return;
                };
                if selected.contains(&next) {
                    if let Some(wait) = pending.remove(&next) {
                        if wait.runnable {
                            add(weights, "runnable", &wait.frames, record.at - wait.out);
                        } else if let Some(wake) = wait.wake {
                            add(weights, "blocked", &wait.frames, wake - wait.out);
                            add(weights, "runnable", &wait.frames, record.at - wake);
                        } else {
                            add(
                                weights,
                                "unclassified_wait",
                                &wait.frames,
                                record.at - wait.out,
                            );
                        }
                    } else {
                        report.coverage.incomplete_intervals += 1;
                    }
                }
                if selected.contains(&prev)
                    && pending
                        .insert(
                            prev,
                            Waiting {
                                out: record.at,
                                wake: None,
                                runnable: prev_state == "R" || prev_state == "R+",
                                frames: record.frames,
                            },
                        )
                        .is_some()
                {
                    report.coverage.incomplete_intervals += 1;
                }
            } else {
                report.coverage.unparsed_records += 1;
            }
        }
    }
}

pub(super) fn decode(text: &str, report: &mut ProfileReport) {
    let selected = report
        .target
        .threads
        .iter()
        .map(|t| t.tid)
        .collect::<HashSet<_>>();
    let mut pending = HashMap::new();
    let mut weights = BTreeMap::new();
    let mut current: Option<Record> = None;
    let mut last = None;
    for line in text.lines().chain(std::iter::once("")) {
        if line.len() > 16 * 1024 {
            report.coverage.unparsed_records += 1;
            report.coverage.incomplete_intervals += pending.len();
            pending.clear();
            current = None;
            continue;
        }
        let lost = line.contains("PERF_RECORD_LOST")
            || line.contains("lost events")
            || line.contains("LOST ");
        let new = header(line);
        if new.is_none()
            && (line.contains("sched:sched_switch:")
                || line.contains("sched:sched_wakeup:")
                || line.contains("cpu-clock:"))
        {
            report.coverage.unparsed_records += 1;
            report.coverage.incomplete_intervals += pending.len();
            pending.clear();
            current = None;
            report.diagnostic(format!(
                "Malformed sample header; no interval bridged: {line}"
            ));
            continue;
        }
        if (new.is_some() || line.trim().is_empty() || lost)
            && let Some(record) = current.take()
        {
            if report.coverage.samples >= report.options.max_samples {
                report.coverage.sample_limit_reached = true;
                break;
            }
            process(
                record,
                report,
                &selected,
                &mut pending,
                &mut weights,
                &mut last,
            );
        }
        if lost {
            // Perf versions vary in lost-record formatting; this counts markers, not claimed lost sample totals.
            report.coverage.lost_events += 1;
            report.coverage.incomplete_intervals += pending.len();
            pending.clear();
            report.diagnostic(format!(
                "Loss marker (lost sample total may be unknown): {line}"
            ));
        } else if let Some(record) = new {
            current = Some(record);
        } else if !line.trim().is_empty() {
            if let Some(record) = current.as_mut() {
                if let Some(value) = frame(line) {
                    if record.frames.len() < 64 {
                        record.frames.push(value);
                    } else {
                        report.coverage.missing_stacks += 1;
                    }
                } else {
                    report.coverage.unparsed_records += 1;
                    report.diagnostic(format!("Unparsed perf stack: {line}"));
                }
            } else {
                report.coverage.unparsed_records += 1;
                report.coverage.incomplete_intervals += pending.len();
                pending.clear();
                report.diagnostic(format!("Unparsed perf record: {line}"));
            }
        }
    }
    report.coverage.incomplete_intervals += pending.len();
    report.stacks = weights
        .into_iter()
        .map(|((category, frames), (weight, observations))| StackWeight {
            frames,
            category,
            weight: weight.to_string(),
            observations,
        })
        .collect();
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiling::{
        ProfileCoverage, ProfileOptions, ProfileState, ProfileTarget, ProfileThread,
    };
    fn report(mode: ProfileMode) -> ProfileReport {
        ProfileReport {
            schema_version: 1,
            session_id: 1,
            state: ProfileState::Completed,
            mode,
            options: ProfileOptions {
                pid: 42,
                start_ticks: "1".into(),
                mode,
                duration_ms: 100,
                max_samples: 100,
                max_output_bytes: 65536,
            },
            target: ProfileTarget {
                pid: 42,
                start_ticks: "1".into(),
                pid_namespace: "fixture".into(),
                threads: vec![ProfileThread {
                    tid: 42,
                    start_ticks: "1".into(),
                }],
            },
            started_unix_ms: "1".into(),
            finished_unix_ms: Some("2".into()),
            stop_reason: None,
            weight_unit: "nanoseconds".into(),
            stacks: vec![],
            diagnostics: vec![],
            coverage: ProfileCoverage::default(),
            semantics: vec![],
        }
    }
    #[test]
    fn separates_observed_blocking_from_runqueue_with_switchout_stack() {
        let mut r = report(ProfileMode::OffCpu);
        decode(
            include_str!("../../tests/fixtures/profiling/scheduler.txt"),
            &mut r,
        );
        let weight = |name| {
            r.stacks
                .iter()
                .filter(|s| s.category == name)
                .map(|s| s.weight.parse::<u64>().unwrap())
                .sum::<u64>()
        };
        assert_eq!(weight("blocked"), 20_000_000);
        assert_eq!(weight("runnable"), 20_000_000);
        assert_eq!(weight("unclassified_wait"), 10_000_000);
        assert!(
            r.stacks
                .iter()
                .find(|s| s.category == "blocked")
                .unwrap()
                .frames[0]
                .contains("worker")
        );
        assert_eq!(r.coverage.incomplete_intervals, 1);
    }
    #[test]
    fn never_bridges_loss_or_open_boundaries() {
        let mut r = report(ProfileMode::OffCpu);
        decode(
            "worker 42/42 1.000000000: sched:sched_switch: prev_pid=42 prev_state=S next_pid=7\n  a schedule (kernel)\n\nLOST 10 events\nother 7/7 2.000000000: sched:sched_switch: prev_pid=7 prev_state=R next_pid=42\n\n",
            &mut r,
        );
        assert!(r.stacks.is_empty());
        assert_eq!(r.coverage.lost_events, 1);
        assert_eq!(r.coverage.incomplete_intervals, 2);
    }
    #[test]
    fn cpu_samples_are_not_wait_durations_and_keep_unresolved_frames() {
        let mut r = report(ProfileMode::OnCpu);
        decode(
            include_str!("../../tests/fixtures/profiling/cpu.txt"),
            &mut r,
        );
        assert_eq!(
            r.stacks
                .iter()
                .map(|s| s.weight.parse::<u64>().unwrap())
                .sum::<u64>(),
            2
        );
        assert_eq!(r.coverage.unresolved_frames, 1);
        assert!(r.stacks.iter().all(|s| s.category == "on_cpu"));
    }
    #[test]
    fn bounds_sample_count_and_rejects_malformed_switch() {
        let mut r = report(ProfileMode::OffCpu);
        r.options.max_samples = 1;
        decode(
            include_str!("../../tests/fixtures/profiling/scheduler.txt"),
            &mut r,
        );
        assert_eq!(r.coverage.samples, 1);
        assert!(r.coverage.sample_limit_reached);
        assert!(r.stacks.is_empty());
        let mut r = report(ProfileMode::OffCpu);
        decode(
            "worker 42/42 1.000000000: sched:sched_switch: prev_pid=42 next_pid=7\n\n",
            &mut r,
        );
        assert_eq!(r.coverage.unparsed_records, 1);
        assert!(r.stacks.is_empty());
    }
    #[test]
    fn timestamp_is_integer_nanoseconds_not_float_rounding() {
        assert_eq!(
            timestamp("1234567890.000000001:"),
            Some(1_234_567_890_000_000_001)
        );
        assert!(timestamp("1.0000000001").is_none());
    }
}
