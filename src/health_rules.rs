use super::*;
use crate::tracing::{TraceReport, TraceState};

fn number(e: &Evidence, key: &str) -> Option<u128> {
    e.values.get(key)?.parse().ok()
}

fn decimal(e: &Evidence, key: &str) -> Option<f64> {
    e.values
        .get(key)?
        .parse::<f64>()
        .ok()
        .filter(|v| v.is_finite())
}

fn low(remaining: u128, total: u128) -> bool {
    total > 0 && remaining <= total && remaining <= total / 20
}

fn finding(
    e: &Evidence,
    rule: &str,
    id: &str,
    severity: Severity,
    title: &str,
    interpretation: &str,
    limits: &[&str],
) -> Finding {
    let concept = concepts()
        .into_iter()
        .find(|c| c.id == id)
        .expect("catalog concept");
    Finding {
        id: format!("{id}:{rule}:{}:{}", e.scope, e.source),
        severity,
        concept_id: id.into(),
        title: title.into(),
        evidence: vec![e.clone()],
        interpretation: interpretation.into(),
        hypotheses: Vec::new(),
        limitations: strings(limits),
        next_steps: concept.safe_checks,
        do_not: strings(&[
            "Do not automatically delete files, close FDs, kill/restart processes, flush caches, change quotas/limits/sysctls or broaden privileges.",
        ]),
    }
}

fn policy(f: &mut Finding, key: &str, value: &str) {
    f.evidence[0].values.insert(key.into(), value.into());
}

pub(super) fn evaluate(observations: &[Evidence]) -> Vec<Finding> {
    let mut findings = Vec::new();
    for e in observations {
        match e.values.get("kind").map(String::as_str) {
            Some("filesystem") => filesystem(e, &mut findings),
            Some("unlinked-open") if number(e, "nlink") == Some(0) => findings.push(finding(e, "link-count-zero", "deleted-open", Severity::Info,
                "Open regular file has zero directory links",
                "Metadata on the selected FD reports nlink=0. The object can remain while references exist; no reclaimable-byte or exclusive-reference estimate is made.",
                &["Includes memfd/non-persistent files. No system-wide reference census. FD numbers, inode identities and metadata can race."])),
            Some("process-fds") => process_fds(e, &mut findings),
            Some("global-files") => global_files(e, &mut findings),
            Some("memory-host") => host_memory(e, &mut findings),
            Some("memory-cgroup") => cgroup_memory(e, &mut findings),
            Some("cpu-cgroup") => cpu(e, &mut findings),
            Some("pressure") => pressure(e, &mut findings),
            Some("disk") => disk(e, &mut findings),
            Some("tcp") => tcp(e, &mut findings),
            Some("task-state") => state(e, &mut findings),
            Some("errno") => if let Some(errno) = e.values.get("errno")
                && let Some(f) = errno_finding(e, errno, false) { findings.push(f); },
            _ => {}
        }
    }
    findings
}

fn filesystem(e: &Evidence, out: &mut Vec<Finding>) {
    // A read-only filesystem is not broken merely because its fixed image is full.
    let readonly = e.values.get("read_only").is_some_and(|s| s == "true");
    for (id, total_key, free_key) in [
        ("inodes", "total_inodes", "free_inodes"),
        ("space-quotas", "total_bytes", "available_bytes"),
    ] {
        let Some((total, free)) = number(e, total_key).zip(number(e, free_key)) else {
            continue;
        };
        let valid = total > 0
            && free <= total
            && (id == "inodes" || number(e, "free_bytes").is_some_and(|f| f <= total && free <= f));
        if !valid {
            out.push(finding(e, "invalid-counters", id, Severity::Info, "Capacity accounting is unavailable or inconsistent",
                "Zero total or inconsistent free/available counters cannot establish exhaustion or healthy headroom.", &["No capacity percentage is computed."]));
        } else if !readonly && low(free, total) {
            let mut f = finding(
                e,
                "headroom",
                id,
                if free == 0 {
                    Severity::Critical
                } else {
                    Severity::Warning
                },
                if id == "inodes" {
                    "Low inode headroom"
                } else {
                    "Low available-byte headroom"
                },
                if id == "inodes" {
                    "Valid statvfs inode counters meet the stated policy. Inodes can be exhausted while bytes remain; a snapshot does not predict growth or prove a failed syscall."
                } else {
                    "Valid statvfs available-byte counters meet the stated policy for ordinary allocation. This is not a user/group/project quota measurement or proof of a failed syscall."
                },
                &[
                    "<=5% remaining is an attention policy, not a universal failure threshold. No trend or time-to-full inference. Namespace and filesystem scope are explicit.",
                ],
            );
            policy(&mut f, "policy_remaining_percent_lte", "5");
            out.push(f);
        }
    }
    if let Some((free, available)) = number(e, "free_bytes").zip(number(e, "available_bytes"))
        && number(e, "total_bytes")
            .is_some_and(|total| total > 0 && free <= total && available < free)
    {
        let mut f = finding(
            e,
            "free-not-available",
            "space-quotas",
            Severity::Info,
            "Free blocks exceed blocks available to ordinary allocation",
            "free_bytes - available_bytes is observed headroom unavailable to ordinary allocation; reserved space or filesystem accounting may explain it. This difference is not proof of a quota or exclusively root-reserved blocks.",
            &[
                "statvfs is a filesystem view, not per-user/project quota usage. Filesystem implementations differ.",
            ],
        );
        policy(
            &mut f,
            "unavailable_free_bytes",
            &(free - available).to_string(),
        );
        out.push(f);
    }
}

fn process_fds(e: &Evidence, out: &mut Vec<Finding>) {
    let Some((count, limit)) = number(e, "count").zip(number(e, "soft_limit")) else {
        return;
    };
    if e.values.get("truncated").is_some_and(|v| v == "true") {
        return;
    }
    if count >= limit || low(limit - count, limit) {
        let mut f = finding(
            e,
            "soft-limit-headroom",
            "fd-ofd",
            Severity::Warning,
            "Selected-process descriptor count is near its soft limit",
            "Observed FD entries approach or exceed the numeric RLIMIT_NOFILE soft limit under the stated policy. A finite zero limit permits no new descriptor allocation; it is not 'unlimited'. EMFILE requires an observed failure; FDs are not OFDs and sharing cannot be inferred by counting them.",
            &[
                "FD snapshots race and sparse FD indices/changed limits affect allocation. Unlimited or unreadable limits are not zero. No global file-table inference.",
            ],
        );
        policy(&mut f, "policy_remaining_percent_lte", "5");
        out.push(f);
    }
}

fn global_files(e: &Evidence, out: &mut Vec<Finding>) {
    let Some((used, max)) = number(e, "used").zip(number(e, "maximum")) else {
        return;
    };
    if used >= max || low(max - used, max) {
        let mut f = finding(
            e,
            "global-headroom",
            "fd-ofd",
            Severity::Warning,
            "Global kernel file-description table has low headroom",
            "file-nr allocated-minus-unused approaches file-max under the stated policy. This is kernel-wide file-description accounting, not the selected process's FD count. ENFILE is distinct from EMFILE.",
            &[
                "Kernel accounting and limits can change; a near-limit snapshot is not proof that an open failed.",
            ],
        );
        policy(&mut f, "policy_remaining_percent_lte", "5");
        out.push(f);
    }
}

fn host_memory(e: &Evidence, out: &mut Vec<Finding>) {
    if let Some((available, total)) = number(e, "MemAvailable").zip(number(e, "MemTotal"))
        && low(available, total)
    {
        let mut f = finding(
            e,
            "available-headroom",
            "memory",
            Severity::Warning,
            "Low kernel MemAvailable estimate",
            "MemAvailable meets the stated attention policy. It includes reclaimability estimates and differs from MemFree; cached memory is not necessarily exhausted memory. This is not a process leak or proof of OOM.",
            &["Global/visible kernel meminfo is not a container's effective cgroup limit."],
        );
        policy(&mut f, "policy_remaining_percent_lte", "5");
        out.push(f);
    }
    if let Some((free, total)) = number(e, "SwapFree").zip(number(e, "SwapTotal"))
        && total > 0
        && free <= total
        && free < total
    {
        out.push(finding(e, "swap-in-use", "memory", Severity::Info, "Swap is in use",
            "SwapTotal exceeds SwapFree in this snapshot. Resident swapped pages do not prove current swapping, thrashing or an OOM incident.",
            &["Swap-in/out rates and workload latency are required to establish active thrashing; no-swap configurations are not failures."]));
    }
}

fn cgroup_memory(e: &Evidence, out: &mut Vec<Finding>) {
    if let Some((current, max)) = number(e, "memory.current").zip(number(e, "memory.max"))
        && (current >= max || low(max - current, max))
    {
        let mut f = finding(
            e,
            "node-limit-headroom",
            "memory",
            Severity::Warning,
            "Cgroup memory approaches its node limit",
            "memory.current approaches or exceeds this node's finite memory.max setting. Counters cover this cgroup and descendants, not only the selected PID. This alone proves neither a leak nor an OOM kill.",
            &[
                "Effective ancestor limits are unknown. 'max' only means unlimited at this node. Current usage and settings may change non-atomically.",
            ],
        );
        policy(&mut f, "policy_remaining_percent_lte", "5");
        out.push(f);
    }
    for key in ["memory.events.oom_kill", "memory.events.local.oom_kill"] {
        let delta_key = format!("{key}_delta");
        let Some(total) = number(e, key).filter(|v| *v > 0) else {
            continue;
        };
        let delta = number(e, &delta_key);
        let mut f = finding(
            e,
            key,
            "memory",
            if delta.is_some_and(|d| d > 0) {
                Severity::Warning
            } else {
                Severity::Info
            },
            if delta.is_some_and(|d| d > 0) {
                "OOM-kill counter increased during the measured interval"
            } else {
                "Historical OOM-kill counter is nonzero"
            },
            if delta.is_some_and(|d| d > 0) {
                "A monotonic oom_kill counter increased between observations of the same cgroup directory identity. Hierarchical and local event counters overlap; do not sum them. This does not identify a killed PID or prove a selected-process OOM."
            } else {
                "This cumulative counter records history, not a new/current OOM incident. Missing/reset deltas cannot establish new events. Exit status 137 alone is not proof of OOM."
            },
            &[
                "Cgroup directory identity, scope and interval are retained; concurrent limit changes and ancestor events require correlation. No victim attribution from this counter.",
            ],
        );
        policy(&mut f, "historical_total", &total.to_string());
        out.push(f);
    }
    for key in [
        "memory.events.high_delta",
        "memory.events.max_delta",
        "memory.events.oom_delta",
    ] {
        if number(e, key).is_some_and(|v| v > 0) {
            out.push(finding(e, key, "memory", Severity::Warning, "Cgroup memory event counter increased",
                "A hierarchical memory high/max/oom event increased in this interval. Reclaim/throttling or allocation pressure needs correlation; an oom event is not equivalent to an oom_kill event.",
                &["Events can be in descendants; this does not establish a selected-process failure."]));
        }
    }
}

fn cpu(e: &Evidence, out: &mut Vec<Finding>) {
    if number(e, "cpu.stat.nr_throttled_delta").is_some_and(|n| n > 0) {
        out.push(finding(e, "throttled-interval", "cpu", Severity::Warning, "Cgroup CPU throttling observed in the interval",
            "nr_throttled increased between matching cgroup samples. CPU bandwidth enforcement occurred in this cgroup scope; busy CPU alone is not an alarm. cpu.max quota/period is a bandwidth ratio, not a physical core count.",
            &["Effective ancestor CPU quotas are not collected. Throttled duration can accumulate across run queues and must not be interpreted as process CPU time or capped at 100%."]));
    }
    if let Some(setting) = e.values.get("cpu.max") {
        let parts: Vec<_> = setting.split_whitespace().collect();
        if parts.len() == 2
            && parts[0] != "max"
            && parts[0].parse::<u64>().ok().is_some_and(|quota| quota > 0)
            && parts[1]
                .parse::<u64>()
                .ok()
                .is_some_and(|period| period > 0)
        {
            out.push(finding(e, "finite-bandwidth", "cpu", Severity::Info, "Finite cgroup CPU bandwidth setting",
                "This node has a finite cpu.max quota and period. The ratio describes aggregate logical-CPU time bandwidth, not affinity, physical cores or guaranteed capacity. The setting itself is not a performance fault.",
                &["SMT siblings share physical resources. Ancestor limits/cpusets may restrict further; load includes runnable and uninterruptible tasks, not just CPU demand."]));
        }
    }
}

fn pressure(e: &Evidence, out: &mut Vec<Finding>) {
    let Some(id) = e
        .values
        .get("resource")
        .filter(|s| matches!(s.as_str(), "memory" | "cpu" | "io"))
    else {
        return;
    };
    if decimal(e, "some_avg10").is_some_and(|v| (10.0..=100.0).contains(&v)) {
        let mut f = finding(
            e,
            "psi-avg10",
            id,
            Severity::Warning,
            "PSI reports resource-stall time",
            "PSI some avg10 meets the stated attention policy: at least some tasks stalled on this resource. The ten-second moving average is not the short sampling interval and does not identify the selected process or root cause.",
            &[
                "Kernel and cgroup PSI have different scopes. Stall wall time is not process CPU time. CPU activity, iowait or RSS alone would not establish this condition.",
            ],
        );
        policy(&mut f, "policy_psi_some_avg10_percent_gte", "10");
        out.push(f);
    }
}

fn disk(e: &Evidence, out: &mut Vec<Finding>) {
    let Some(ms) = e.interval_ms.filter(|ms| ms.is_finite() && *ms > 0.0) else {
        return;
    };
    let queue = number(e, "weighted_ms_delta").map(|v| v as f64 / ms);
    for (op, count_key, time_key) in [
        ("reads", "reads_delta", "read_ms_delta"),
        ("writes", "writes_delta", "write_ms_delta"),
    ] {
        if let Some((count, time)) = number(e, count_key).zip(number(e, time_key))
            && count >= 5
            && time as f64 / count as f64 >= 50.0
            && queue.is_some_and(|v| v >= 1.0)
        {
            let mut f = finding(
                e,
                op,
                "io",
                Severity::Warning,
                "Completed-I/O latency and queue estimate meet attention policy",
                "At least five completed operations average at least 50ms and the weighted-time queue estimate is at least one during this interval. Correlate with latency requirements; this is not proof of a failing/slow physical disk or selected-process causation.",
                &[
                    "Means are not percentiles. Layers/partitions overlap and must not be summed; device counters include other workloads. iowait alone is not storage proof; syscall bytes differ from block/storage bytes.",
                ],
            );
            policy(&mut f, "policy_completed_operations_gte", "5");
            policy(&mut f, "policy_mean_completion_ms_gte", "50");
            policy(&mut f, "policy_average_queue_gte", "1");
            policy(
                &mut f,
                "observed_mean_completion_ms",
                &(time as f64 / count as f64).to_string(),
            );
            policy(
                &mut f,
                "observed_average_queue",
                &queue.expect("queue checked").to_string(),
            );
            out.push(f);
        }
    }
}

fn tcp(e: &Evidence, out: &mut Vec<Finding>) {
    if number(e, "close_wait").is_some_and(|v| v > 0) {
        out.push(finding(e, "close-wait-snapshot", "tcp", Severity::Info, "CLOSE_WAIT sockets observed in namespace snapshot",
            "The peer has closed its send direction and the local endpoint is awaiting application close. This namespace snapshot does not prove a persistent application socket leak or selected-process ownership.",
            &["Correlate selected FD inode candidates and repeated lifetime-matched samples; socket snapshots race. No active probes or packet capture."]));
    }
    if number(e, "time_wait").is_some_and(|v| v > 0) {
        out.push(finding(e, "time-wait-snapshot", "tcp", Severity::Info, "TIME_WAIT sockets observed; often normal",
            "TIME_WAIT is normal TCP lifecycle protection after active close. A count alone is not exhaustion, a leak, retransmission evidence or an incident.",
            &["TIME_WAIT often has no process FD. Port exhaustion needs application errno, namespace/port range and workload evidence, not this snapshot."]));
    }
}

fn state(e: &Evidence, out: &mut Vec<Finding>) {
    match e.values.get("state").map(String::as_str) {
        Some("Z") => out.push(finding(e, "zombie", "process-states", Severity::Info, "Zombie task observed",
            "A zombie is dead and awaiting parent reaping. It is not a running RAM/CPU consumer. The parent PID in the evidence identifies a reaping investigation, not a target to kill.",
            &["One snapshot does not establish persistence, accumulation or a broken supervisor."])),
        Some("D") => out.push(finding(e, "uninterruptible", "process-states", Severity::Info, "Uninterruptible task state observed",
            "D means uninterruptible sleep at this observation, not necessarily disk I/O. Kernel locks, drivers, network filesystems and other waits are possible hypotheses.",
            &["No persistence or root-cause claim. Read wchan/stack only if already permitted and correlate interval storage/PSI evidence."])),
        _ => {}
    }
}

fn errno_finding(e: &Evidence, errno: &str, historical: bool) -> Option<Finding> {
    let (id, explanation) = match errno {
        "ENOSPC" => (
            "space-quotas",
            "Observed ENOSPC means no space for this operation. Byte capacity, inode accounting, metadata requirements and filesystem-specific reservations require distinct checks; it is not EDQUOT.",
        ),
        "EDQUOT" => (
            "space-quotas",
            "Observed EDQUOT is actual quota-related failure evidence. It does not identify user/group/project quota type or prove quotas are currently exceeded.",
        ),
        "EMFILE" => (
            "fd-ofd",
            "Observed EMFILE is an operation-specific descriptor/resource limit error (commonly process RLIMIT_NOFILE; some syscalls have other limits). It does not prove global file-description exhaustion.",
        ),
        "ENFILE" => (
            "fd-ofd",
            "Observed ENFILE is an operation-specific system resource limit error (commonly the global file-description table; pipe creation can also hit pipe-memory limits). It is not the process FD soft limit.",
        ),
        "EACCES" => (
            "permissions",
            "Observed EACCES is an access denial for this exact operation. Path traversal, UID/GID/mode/ACL checks and MAC policy are hypotheses; no specific cause is proven.",
        ),
        "EPERM" => (
            "permissions",
            "Observed EPERM means this operation was not permitted. Capability checks, namespaces, seccomp, immutable flags or MAC policy may be relevant; it does not mean every denial is fixed by chmod.",
        ),
        "EROFS" => (
            "permissions",
            "Observed EROFS indicates an operation rejected on a read-only filesystem. Intentional read-only mounts are not automatically broken; investigate only this actual failed operation.",
        ),
        "ECONNREFUSED" => (
            "tcp",
            "Observed ECONNREFUSED indicates this connection operation was refused. A missing listener, rejection policy or another network response requires separate evidence; this does not identify the refusing component.",
        ),
        "ETIMEDOUT" => (
            "tcp",
            "Observed ETIMEDOUT indicates this operation timed out. Packet loss, remote delay and application/kernel timeout policy are hypotheses, not proven causes.",
        ),
        "ENETUNREACH" | "EHOSTUNREACH" => (
            "tcp",
            "Observed reachability error requires route and network-namespace verification at the operation time. It does not prove DNS failure or identify a failed router.",
        ),
        "EADDRNOTAVAIL" => (
            "tcp",
            "Observed EADDRNOTAVAIL means the requested local address was unavailable for this operation. Bind address, namespace and ephemeral-port accounting require distinct checks; port exhaustion is not established by TCP state counts.",
        ),
        _ => return None,
    };
    let mut f = finding(
        e,
        &format!(
            "{}-{errno}",
            if historical { "historical" } else { "observed" }
        ),
        id,
        if historical {
            Severity::Info
        } else {
            Severity::Warning
        },
        &format!(
            "{} {errno}",
            if historical {
                "Historical trace observed"
            } else {
                "Collector read observed"
            }
        ),
        explanation,
        &[if historical {
            "Historical trace evidence retains original time/identity. It does not establish a failure at the current health inspection time."
        } else {
            "This was the collector's own read failure, not proof the selected application had the same failure."
        }],
    );
    f.hypotheses = match errno {
        "EACCES" | "EPERM" => strings(&[
            "Inspect existing UID/GID, directory traversal, ACL, capabilities, namespace and MAC/audit evidence without privilege escalation.",
        ]),
        "ENOSPC" => strings(&[
            "Check bytes and inodes on the exact filesystem and allocation context; do not infer one from the other.",
        ]),
        _ => Vec::new(),
    };
    Some(f)
}

pub(super) fn trace_findings(report: &mut HealthReport, trace: &TraceReport) {
    let matches = report.target.as_ref().is_some_and(|target| {
        target.pid == trace.target.pid
            && target.start_ticks == trace.target.start_ticks
            && target.pid_namespace.as_deref() == Some(trace.target.pid_namespace.as_str())
            && target.network_namespace.as_deref() == Some(trace.target.network_namespace.as_str())
    });
    if !matches || trace.state == TraceState::Running || trace.finished_unix_ms.is_none() {
        report.coverage.push(Coverage { concept_id: "permissions".into(), status: CoverageStatus::Unknown, scope: "supplied trace".into(),
            detail: "Trace rejected: needs completed/frozen capture and matching PID, start_ticks, PID namespace and network namespace; no historical errno attached.".into() });
        return;
    }
    let mut seen = std::collections::BTreeSet::new();
    for event in trace.events.iter().take(20_000).filter(|e| e.complete) {
        let Some(errno) = event.error.as_deref() else {
            continue;
        };
        if !seen.insert(errno) {
            continue;
        }
        let values = BTreeMap::from([
            ("kind".into(), "trace-errno".into()),
            ("errno".into(), errno.into()),
            ("trace_session_id".into(), trace.session_id.to_string()),
            ("tid".into(), event.tid.to_string()),
            (
                "thread_start_ticks".into(),
                trace
                    .target
                    .threads
                    .iter()
                    .find(|t| t.tid == event.tid)
                    .map(|t| t.start_ticks.clone())
                    .unwrap_or_else(|| "unknown".into()),
            ),
            ("syscall".into(), event.syscall.clone()),
            ("event_id".into(), event.id.to_string()),
            ("entry_unix_ns".into(), event.entry_unix_ns.clone()),
            (
                "return_unix_ns".into(),
                event
                    .return_unix_ns
                    .clone()
                    .unwrap_or_else(|| "unknown".into()),
            ),
            ("historical".into(), "true".into()),
            (
                "trace_started_unix_ms".into(),
                trace.started_unix_ms.clone(),
            ),
            (
                "trace_finished_unix_ms".into(),
                trace
                    .finished_unix_ms
                    .clone()
                    .unwrap_or_else(|| "unknown".into()),
            ),
        ]);
        let target = report.target.as_ref().expect("matched target");
        let scope = format!(
            "pid={} start_ticks={} pidns={} netns={}",
            target.pid,
            target.start_ticks,
            trace.target.pid_namespace,
            trace.target.network_namespace
        );
        let original_ms = event
            .entry_unix_ns
            .parse::<u128>()
            .ok()
            .map(|n| (n / 1_000_000).to_string())
            .unwrap_or_else(|| "unknown".into());
        let e = evidence(
            "existing trace syscall error",
            &original_ms,
            None,
            &scope,
            values,
        );
        if let Some(f) = errno_finding(&e, errno, true) {
            report.observations.push(e);
            report.findings.push(f);
        }
    }
    report.coverage.push(Coverage { concept_id: "permissions".into(), status: CoverageStatus::Partial, scope: "supplied historical trace".into(),
        detail: "Lifetime/namespace matched frozen report; bounded to 20000 events, first supported occurrence per errno. Trace may be truncated or incomplete; absence of errors is not current health. Health never starts tracing.".into() });
}

#[cfg(test)]
mod tests {
    use super::*;
    fn observation(kind: &str, pairs: &[(&str, &str)]) -> Evidence {
        let mut values: BTreeMap<String, String> = pairs
            .iter()
            .map(|(k, v)| ((*k).into(), (*v).into()))
            .collect();
        values.insert("kind".into(), kind.into());
        evidence("fixture", "123", Some(200.0), "fixture only", values)
    }
    fn has(e: Evidence, id: &str) -> bool {
        evaluate(&[e]).iter().any(|f| f.concept_id == id)
    }

    #[test]
    fn inode_zero_total_missing_and_invalid_are_not_false_full() {
        for pairs in [
            &[("total_inodes", "0"), ("free_inodes", "0")][..],
            &[("total_inodes", "10"), ("free_inodes", "11")],
            &[("free_inodes", "0")],
        ] {
            assert!(
                !evaluate(&[observation("filesystem", pairs)])
                    .iter()
                    .any(|f| f.severity == Severity::Critical)
            );
        }
        let f = evaluate(&[observation(
            "filesystem",
            &[
                ("total_inodes", "100"),
                ("free_inodes", "0"),
                ("total_bytes", "1000"),
                ("free_bytes", "900"),
                ("available_bytes", "900"),
            ],
        )]);
        assert_eq!(
            f.iter()
                .filter(|f| f.concept_id == "inodes" && f.severity == Severity::Critical)
                .count(),
            1
        );
        assert!(!has(
            observation(
                "filesystem",
                &[("total_inodes", "100"), ("free_inodes", "6")]
            ),
            "inodes"
        ));
        assert!(!has(
            observation(
                "filesystem",
                &[
                    ("total_inodes", "100"),
                    ("free_inodes", "0"),
                    ("read_only", "true")
                ]
            ),
            "inodes"
        ));
    }

    #[test]
    fn available_free_reserved_distinction_uses_exact_large_integers() {
        let f = evaluate(&[observation(
            "filesystem",
            &[
                ("total_bytes", "18446744073709551615"),
                ("free_bytes", "18446744073709551614"),
                ("available_bytes", "0"),
            ],
        )]);
        assert!(f.iter().any(|f| f.severity == Severity::Critical));
        assert!(f.iter().any(|f| {
            f.evidence[0]
                .values
                .get("unavailable_free_bytes")
                .is_some_and(|v| v == "18446744073709551614")
        }));
        assert!(
            !evaluate(&[observation(
                "filesystem",
                &[
                    ("total_bytes", "100"),
                    ("free_bytes", "1"),
                    ("available_bytes", "2")
                ]
            )])
            .iter()
            .any(|f| f.severity == Severity::Critical)
        );
    }

    #[test]
    fn unlink_requires_actual_zero_links() {
        assert!(has(
            observation("unlinked-open", &[("nlink", "0")]),
            "deleted-open"
        ));
        assert!(!has(
            observation("unlinked-open", &[("target", "/file (deleted)")]),
            "deleted-open"
        ));
        assert!(!has(
            observation("unlinked-open", &[("nlink", "1")]),
            "deleted-open"
        ));
    }

    #[test]
    fn descriptors_and_global_descriptions_are_distinct_unlimited_is_not_zero() {
        assert!(has(
            observation("process-fds", &[("count", "98"), ("soft_limit", "100")]),
            "fd-ofd"
        ));
        for limit in ["unlimited", "unknown"] {
            assert!(!has(
                observation("process-fds", &[("count", "98"), ("soft_limit", limit)]),
                "fd-ofd"
            ));
        }
        assert!(!has(
            observation(
                "process-fds",
                &[
                    ("count", "98"),
                    ("soft_limit", "100"),
                    ("truncated", "true")
                ]
            ),
            "fd-ofd"
        ));
        assert!(has(
            observation("global-files", &[("used", "980"), ("maximum", "1000")]),
            "fd-ofd"
        ));
        assert!(has(
            observation("global-files", &[("used", "0"), ("maximum", "0")]),
            "fd-ofd"
        ));
        assert!(has(
            observation("process-fds", &[("count", "0"), ("soft_limit", "0")]),
            "fd-ofd"
        ));
        assert!(has(
            observation("process-fds", &[("count", "12"), ("soft_limit", "10")]),
            "fd-ofd"
        ));
        assert!(has(
            observation(
                "memory-cgroup",
                &[("memory.current", "0"), ("memory.max", "0")]
            ),
            "memory"
        ));
    }

    #[test]
    fn oom_history_reset_and_missing_data_never_become_new_oom() {
        for delta in [None, Some("0")] {
            let mut e = observation("memory-cgroup", &[("memory.events.oom_kill", "12")]);
            if let Some(delta) = delta {
                e.values
                    .insert("memory.events.oom_kill_delta".into(), delta.into());
            }
            let f = evaluate(&[e]);
            assert_eq!(f[0].severity, Severity::Info);
            assert!(f[0].title.contains("Historical"));
        }
        let f = evaluate(&[observation(
            "memory-cgroup",
            &[
                ("memory.events.oom_kill", "12"),
                ("memory.events.oom_kill_delta", "1"),
            ],
        )]);
        assert_eq!(f[0].severity, Severity::Warning);
        assert!(!has(
            observation(
                "memory-cgroup",
                &[("memory.current", "1024"), ("memory.max", "max")]
            ),
            "memory"
        ));
        assert!(!has(
            observation("memory-host", &[("MemFree", "0"), ("Cached", "9999")]),
            "memory"
        ));
        assert!(has(
            observation("memory-host", &[("MemTotal", "100"), ("MemAvailable", "1")]),
            "memory"
        ));
    }

    #[test]
    fn throttling_is_interval_evidence_not_busy_cpu_or_old_counter() {
        assert!(!has(
            observation("cpu-cgroup", &[("cpu.stat.nr_throttled", "999")]),
            "cpu"
        ));
        assert!(has(
            observation("cpu-cgroup", &[("cpu.stat.nr_throttled_delta", "1")]),
            "cpu"
        ));
        assert!(!has(
            observation("cpu-cgroup", &[("cpu.max", "max 100000")]),
            "cpu"
        ));
        assert!(!has(
            observation("cpu-cgroup", &[("cpu.max", "1 0")]),
            "cpu"
        ));
        assert!(has(
            observation("cpu-cgroup", &[("cpu.max", "50000 100000")]),
            "cpu"
        ));
        assert!(!has(
            observation("process-sample", &[("cpu_percent", "100")]),
            "cpu"
        ));
    }

    #[test]
    fn storage_policy_requires_interval_completions_latency_and_queue() {
        let e = observation(
            "disk",
            &[
                ("reads_delta", "5"),
                ("read_ms_delta", "250"),
                ("weighted_ms_delta", "200"),
            ],
        );
        assert!(has(e.clone(), "io"));
        let mut missing = e.clone();
        missing.values.remove("reads_delta");
        assert!(!has(missing, "io"));
        let mut no_interval = e;
        no_interval.interval_ms = Some(0.0);
        assert!(!has(no_interval, "io"));
        assert!(!has(
            observation("cpu-global", &[("iowait_percent", "99")]),
            "io"
        ));
    }

    #[test]
    fn tcp_normality_and_transient_states_have_no_leak_persistence_alarm() {
        let f = evaluate(&[observation(
            "tcp",
            &[("time_wait", "999"), ("close_wait", "2")],
        )]);
        assert_eq!(f.len(), 2);
        assert!(f.iter().all(|f| f.severity == Severity::Info));
        assert!(evaluate(&[observation("tcp", &[("time_wait", "0")])]).is_empty());
        for value in ["Z", "D"] {
            let f = evaluate(&[observation("task-state", &[("state", value)])]);
            assert_eq!(f[0].severity, Severity::Info);
        }
        assert!(!has(
            observation("task-state", &[("state", "R")]),
            "process-states"
        ));
    }

    #[test]
    fn errno_mapping_and_unknown_coverage_are_not_success_shaped() {
        for (errno, id) in [
            ("EACCES", "permissions"),
            ("EPERM", "permissions"),
            ("EROFS", "permissions"),
            ("ENOSPC", "space-quotas"),
            ("EDQUOT", "space-quotas"),
            ("EMFILE", "fd-ofd"),
            ("ENFILE", "fd-ofd"),
            ("ECONNREFUSED", "tcp"),
            ("ETIMEDOUT", "tcp"),
            ("ENETUNREACH", "tcp"),
            ("EHOSTUNREACH", "tcp"),
            ("EADDRNOTAVAIL", "tcp"),
        ] {
            let f = errno_finding(&observation("errno", &[]), errno, true).unwrap();
            assert_eq!(f.concept_id, id);
            assert_eq!(f.severity, Severity::Info);
            assert!(f.limitations[0].contains("Historical"));
        }
        assert!(errno_finding(&observation("errno", &[]), "ENOENT", false).is_none());
        assert!(evaluate(&[]).is_empty());
    }

    #[test]
    fn psi_rejects_nonfinite_and_nonpercent_values() {
        for value in ["NaN", "inf", "101", "-1", "9.99"] {
            assert!(!has(
                observation("pressure", &[("resource", "cpu"), ("some_avg10", value)]),
                "cpu"
            ));
        }
        assert!(has(
            observation("pressure", &[("resource", "cpu"), ("some_avg10", "10")]),
            "cpu"
        ));
    }

    fn trace_fixture() -> TraceReport {
        use crate::tracing::*;
        TraceReport {
            schema_version: 1,
            session_id: 7,
            backend: TraceBackend::Strace,
            state: TraceState::Completed,
            options: TraceOptions::for_pid(42),
            target: TargetIdentity {
                pid: 42,
                start_ticks: "99".into(),
                pid_namespace: "pid:[1]".into(),
                network_namespace: "net:[2]".into(),
                threads: vec![ThreadIdentity {
                    tid: 42,
                    start_ticks: "99".into(),
                }],
            },
            attached_tids: vec![42],
            started_unix_ms: "1000".into(),
            finished_unix_ms: Some("1100".into()),
            stop_reason: None,
            events: vec![SyscallEvent {
                id: 1,
                tid: 42,
                syscall: "openat".into(),
                arguments: "fixture".into(),
                result: Some("-1".into()),
                error: Some("EDQUOT".into()),
                entry_unix_ns: "1001000000".into(),
                return_unix_ns: Some("1002000000".into()),
                duration_ns: Some("1000000".into()),
                complete: true,
                raw: vec![],
            }],
            timeline: vec![],
            counters: vec![],
            diagnostics: vec![],
            limits: TraceLimits::default(),
            semantics: vec![],
        }
    }

    fn empty_report() -> HealthReport {
        HealthReport {
            schema_version: 1,
            captured_unix_ms: "999999".into(),
            interval_ms: 100.0,
            target: Some(Target {
                pid: 42,
                start_ticks: "99".into(),
                pid_namespace: Some("pid:[1]".into()),
                network_namespace: Some("net:[2]".into()),
            }),
            findings: vec![],
            coverage: vec![],
            observations: vec![],
            limitations: vec![],
        }
    }

    #[test]
    fn historical_trace_keeps_original_time_and_rejects_lifetime_namespace_or_running_mismatch() {
        let trace = trace_fixture();
        let mut report = empty_report();
        trace_findings(&mut report, &trace);
        assert_eq!(report.findings.len(), 1);
        assert_eq!(report.findings[0].concept_id, "space-quotas");
        assert_eq!(report.findings[0].evidence[0].observed_unix_ms, "1001");
        assert_eq!(
            report.findings[0].evidence[0].values["thread_start_ticks"],
            "99"
        );
        for field in [
            "pid",
            "start",
            "net",
            "pidns",
            "running",
            "unfinished",
            "incomplete",
        ] {
            let mut trace = trace_fixture();
            match field {
                "pid" => trace.target.pid += 1,
                "start" => trace.target.start_ticks = "100".into(),
                "net" => trace.target.network_namespace = "net:[3]".into(),
                "pidns" => trace.target.pid_namespace = "pid:[3]".into(),
                "running" => trace.state = TraceState::Running,
                "unfinished" => trace.finished_unix_ms = None,
                "incomplete" => trace.events[0].complete = false,
                _ => unreachable!(),
            }
            let mut report = empty_report();
            trace_findings(&mut report, &trace);
            assert!(report.findings.is_empty(), "{field}");
        }
    }
}
