use super::*;
use crate::{memory, resource_io, storage};
use anyhow::{Context, anyhow};
use std::{
    fs,
    path::Path,
    time::{Instant, SystemTime, UNIX_EPOCH},
};

const MAX_MOUNTS: usize = 128;
const MAX_FDS: usize = 1024;
const MAX_THREADS: usize = 128;
const MAX_SOCKETS: usize = 2048;

fn now() -> Result<String> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)?
        .as_millis()
        .to_string())
}

fn map(pairs: &[(&str, String)]) -> BTreeMap<String, String> {
    pairs
        .iter()
        .map(|(k, v)| ((*k).into(), v.clone()))
        .collect()
}

fn coverage(
    report: &mut HealthReport,
    id: &str,
    status: CoverageStatus,
    scope: &str,
    detail: impl Into<String>,
) {
    report.coverage.push(Coverage {
        concept_id: id.into(),
        status,
        scope: scope.into(),
        detail: detail.into(),
    });
}

fn error(report: &mut HealthReport, id: &str, source: &str, scope: &str, error: anyhow::Error) {
    let errno = error
        .chain()
        .find_map(|e| e.downcast_ref::<std::io::Error>())
        .and_then(std::io::Error::raw_os_error);
    let status = match errno {
        Some(libc::EACCES | libc::EPERM) => CoverageStatus::Denied,
        Some(libc::EOPNOTSUPP | libc::ENOSYS) => CoverageStatus::Unsupported,
        _ => CoverageStatus::Unknown,
    };
    coverage(report, id, status, scope, format!("{source}: {error:#}"));
    if let Some(errno) = errno.and_then(errno_name) {
        report.observations.push(evidence(
            "collector-read-error",
            &report.captured_unix_ms,
            None,
            scope,
            map(&[
                ("kind", "errno".into()),
                ("path", source.into()),
                ("errno", errno.into()),
                (
                    "origin",
                    "collector read, not an application syscall".into(),
                ),
            ]),
        ));
    }
}

fn errno_name(errno: i32) -> Option<&'static str> {
    match errno {
        libc::EACCES => Some("EACCES"),
        libc::EPERM => Some("EPERM"),
        libc::EROFS => Some("EROFS"),
        _ => None,
    }
}

fn read(path: impl AsRef<Path>, max: u64) -> Result<String> {
    resource_io::read_bounded(path.as_ref(), max)
}

fn push(
    report: &mut HealthReport,
    kind: &str,
    path: &str,
    at: &str,
    scope: &str,
    mut values: BTreeMap<String, String>,
) {
    values.insert("kind".into(), kind.into());
    values.insert("path".into(), path.into());
    report
        .observations
        .push(evidence(path, at, None, scope, values));
}

pub(super) fn collect(options: HealthOptions) -> Result<HealthReport> {
    let at = now()?;
    let target = options
        .pid
        .map(|pid| -> Result<_> {
            Ok(Target {
                pid,
                start_ticks: resource_io::stat(pid)?.start.to_string(),
                pid_namespace: namespace(pid, "pid"),
                network_namespace: namespace(pid, "net"),
            })
        })
        .transpose()?;
    let host = format!(
        "collector mount namespace={}",
        namespace(std::process::id(), "mnt").unwrap_or_else(|| "unknown".into())
    );
    let scope = target.as_ref().map(|t| {
        format!(
            "pid={} start_ticks={} pidns={} netns={}",
            t.pid,
            t.start_ticks,
            t.pid_namespace.as_deref().unwrap_or("unknown"),
            t.network_namespace.as_deref().unwrap_or("unknown")
        )
    });
    let mut report = HealthReport {
        schema_version: 1,
        captured_unix_ms: at,
        interval_ms: 0.0,
        target,
        findings: vec![],
        coverage: vec![],
        observations: vec![],
        limitations: strings(&[
            "Read-only bounded observations, not an atomic system snapshot or a global healthy verdict. No automatic remediation.",
            "Capacity calls on known local filesystem types can block; no network/FUSE/autofs capacity probes, process-wide FD scan, active network probes, DNS, writes or tracing.",
            "Policy: low headroom means <=5% remaining; PSI attention threshold is >=10% avg10. These are investigation policies, not universal failure proofs.",
            "No trend, persistence or time-to-full is inferred from one snapshot. Sampling covers only the stated short interval.",
            "Cgroup limits are node settings, not the effective minimum across ancestors. Ancestor restrictions, quota metadata, ACL/MAC policy and socket ownership outside selected FDs remain unmeasured.",
        ]),
    };
    let process_scope = scope.as_deref();
    let before_start = Instant::now();
    capture(&mut report, process_scope, &host)?;
    let split = report.observations.len();
    std::thread::sleep(options.interval);
    let second_start = Instant::now();
    capture(&mut report, process_scope, &host)?;
    let elapsed = second_start.duration_since(before_start).as_secs_f64() * 1000.0;
    interval_deltas(&mut report, split, elapsed);
    let at = now()?;
    filesystems(&mut report, &host, &at);
    global_files(&mut report, &at);
    if let Some(scope) = &scope {
        process_details(&mut report, scope, &at);
    } else {
        for id in [
            "deleted-open",
            "fd-ofd",
            "memory",
            "cpu",
            "tcp",
            "process-states",
        ] {
            coverage(
                &mut report,
                id,
                CoverageStatus::NotSelected,
                "process",
                "No PID selected; process-specific context was not inspected.",
            );
        }
    }
    coverage(
        &mut report,
        "space-quotas",
        CoverageStatus::Unknown,
        "quota metadata",
        "User/group/project quota limits and usage were not queried. No inference that quotas are disabled, healthy, or equal to filesystem capacity.",
    );
    coverage(
        &mut report,
        "permissions",
        CoverageStatus::Partial,
        "existing read failures / optional supplied trace",
        "Only actual observed failures are evaluated. No write probes, privilege changes, ACL/capability/MAC audit or intentional read-only mount alarms.",
    );
    if let Some(target) = &report.target
        && (resource_io::stat(target.pid)?.start.to_string() != target.start_ticks
            || namespace(target.pid, "pid") != target.pid_namespace
            || namespace(target.pid, "net") != target.network_namespace)
    {
        bail!(
            "selected PID lifetime or namespaces changed during health collection; sample discarded"
        );
    }
    report.interval_ms = elapsed;
    Ok(report)
}

fn namespace(pid: u32, name: &str) -> Option<String> {
    fs::read_link(format!("/proc/{pid}/ns/{name}"))
        .ok()
        .map(|v| v.to_string_lossy().into_owned())
}

fn capture(report: &mut HealthReport, scope: Option<&str>, host: &str) -> Result<()> {
    let at = now()?;
    for (id, name) in [("memory", "memory"), ("cpu", "cpu"), ("io", "io")] {
        let path = format!("/proc/pressure/{name}");
        pressure(
            report,
            id,
            &path,
            &at,
            "visible kernel /proc/pressure (not a container limit)",
            None,
        );
    }
    let path = "/proc/meminfo";
    match read(path, 65536).and_then(|text| {
        memory::parse_bytes(
            &text,
            &[
                "MemTotal",
                "MemAvailable",
                "MemFree",
                "Cached",
                "SReclaimable",
                "SwapTotal",
                "SwapFree",
                "Dirty",
                "Writeback",
            ],
        )
    }) {
        Ok(values) => {
            let complete = values.contains_key("MemTotal") && values.contains_key("MemAvailable");
            push(
                report,
                "memory-host",
                path,
                &at,
                "visible kernel meminfo",
                values,
            );
            coverage(
                report,
                "memory",
                if complete {
                    CoverageStatus::Observed
                } else {
                    CoverageStatus::Partial
                },
                "visible kernel meminfo",
                "Snapshot; cache is not necessarily exhausted memory. RSS alone is not a leak.",
            );
        }
        Err(e) => error(report, "memory", path, host, e),
    }
    disk_sample(report, &at, host);
    match read("/proc/loadavg", 4096) {
        Ok(text) => push(
            report,
            "load",
            "/proc/loadavg",
            &at,
            "visible kernel load",
            map(&[("loadavg", text.trim().into())]),
        ),
        Err(e) => error(report, "cpu", "/proc/loadavg", host, e),
    }
    let path = "/proc/stat";
    match read(path, 1024 * 1024).and_then(|text| global_cpu(&text)) {
        Ok(values) => push(
            report,
            "cpu-global",
            path,
            &at,
            "visible kernel logical CPU accounting",
            values,
        ),
        Err(e) => error(report, "cpu", path, host, e),
    }
    let Some(scope) = scope else { return Ok(()) };
    let pid = report.target.as_ref().context("missing target")?.pid;
    let path = format!("/proc/{pid}/stat");
    match read(&path, 65536).and_then(|text| process_stat(pid, &text)) {
        Ok(values) => push(report, "process-sample", &path, &at, scope, values),
        Err(e) => error(report, "process-states", &path, scope, e),
    }
    match read(format!("/proc/{pid}/io"), 16384).and_then(|text| colon_counters(&text)) {
        Ok(values) => push(
            report,
            "process-io",
            &format!("/proc/{pid}/io"),
            &at,
            scope,
            values,
        ),
        Err(e) => error(report, "io", &format!("/proc/{pid}/io"), scope, e),
    }
    let membership_path = format!("/proc/{pid}/cgroup");
    let cgroup = read(&membership_path, 65536).and_then(|membership| {
        let mounts = read("/proc/self/mountinfo", 4 * 1024 * 1024)?;
        let data = memory::collect_health(&membership, &mounts)?;
        if membership != read(&membership_path, 65536)? {
            bail!("cgroup membership changed during sampling");
        }
        Ok(data)
    });
    match cgroup {
        Ok(data) => cgroup_sample(report, data, &at, scope),
        Err(e) => {
            error(report, "memory", &membership_path, scope, e);
            coverage(
                report,
                "cpu",
                CoverageStatus::Unknown,
                scope,
                "CPU cgroup unavailable; no quota/throttling inference.",
            );
        }
    }
    Ok(())
}

fn pressure(
    report: &mut HealthReport,
    id: &str,
    path: &str,
    at: &str,
    scope: &str,
    text: Option<&str>,
) {
    let parsed = match text {
        Some(text) => memory::parse_pressure(text),
        None => read(path, 4096).and_then(|text| memory::parse_pressure(&text)),
    };
    match parsed {
        Ok(p) => {
            let mut values = map(&[
                ("resource", id.into()),
                ("some_avg10", p.some.avg10.to_string()),
                ("some_total_us", p.some.total_us),
            ]);
            if let Some(full) = p.full {
                values.insert("full_avg10".into(), full.avg10.to_string());
                values.insert("full_total_us".into(), full.total_us);
            }
            push(report, "pressure", path, at, scope, values);
            coverage(
                report,
                id,
                CoverageStatus::Observed,
                scope,
                format!(
                    "{path}: PSI averages plus bounded counter interval when valid; pressure measures stalled wall time, not process CPU time."
                ),
            );
        }
        Err(e) => error(report, id, path, scope, e),
    }
}

fn cgroup_sample(
    report: &mut HealthReport,
    data: memory::HealthCgroup,
    at: &str,
    process_scope: &str,
) {
    let scope = format!(
        "{process_scope} {}; dev={} inode={}",
        data.scope, data.identity.0, data.identity.1
    );
    for (kind, id, names) in [
        (
            "memory-cgroup",
            "memory",
            &[
                "memory.current",
                "memory.max",
                "memory.high",
                "memory.swap.current",
                "memory.swap.max",
                "memory.events",
                "memory.events.local",
            ][..],
        ),
        (
            "cpu-cgroup",
            "cpu",
            &["cpu.max", "cpu.stat", "cpuset.cpus.effective"][..],
        ),
    ] {
        let mut values = BTreeMap::new();
        for &name in names {
            if let Some(text) = data.files.get(name) {
                if matches!(name, "memory.events" | "memory.events.local" | "cpu.stat") {
                    match key_counters(text) {
                        Ok(counters) => {
                            for (key, value) in counters {
                                values.insert(format!("{name}.{key}"), value);
                            }
                        }
                        Err(e) => error(report, id, name, &scope, e),
                    }
                } else {
                    values.insert(name.into(), text.trim().into());
                }
            }
        }
        push(report, kind, "rooted cgroup-v2 files", at, &scope, values);
        coverage(
            report,
            id,
            if data.warnings.is_empty() {
                CoverageStatus::Observed
            } else {
                CoverageStatus::Partial
            },
            &scope,
            format!(
                "Node settings only, effective ancestor limits unknown; memory.events hierarchical, events.local local. {}",
                data.warnings.join("; ")
            ),
        );
    }
    for (id, name) in [("memory", "memory.pressure"), ("cpu", "cpu.pressure")] {
        if let Some(text) = data.files.get(name) {
            pressure(report, id, name, at, &scope, Some(text));
        }
    }
}

fn process_stat(pid: u32, text: &str) -> Result<BTreeMap<String, String>> {
    let counters = resource_io::parse_stat(pid, text)?;
    let close = text.rfind(')').context("missing process name")?;
    let fields: Vec<_> = text[close + 1..].split_whitespace().collect();
    Ok(map(&[
        ("start_ticks", counters.start.to_string()),
        ("minor_faults", counters.minor.to_string()),
        ("major_faults", counters.major.to_string()),
        ("state", fields[0].into()),
        ("parent_pid", fields[1].parse::<u32>()?.to_string()),
        (
            "cpu_ticks",
            fields[11]
                .parse::<u64>()?
                .checked_add(fields[12].parse()?)
                .context("CPU ticks overflow")?
                .to_string(),
        ),
        ("threads", fields[17].parse::<u64>()?.to_string()),
    ]))
}

fn key_counters(text: &str) -> Result<BTreeMap<String, String>> {
    let mut result = BTreeMap::new();
    for line in text.lines() {
        let parts: Vec<_> = line.split_whitespace().collect();
        if parts.len() != 2
            || result
                .insert(parts[0].into(), parts[1].parse::<u64>()?.to_string())
                .is_some()
        {
            bail!("invalid/duplicate counter row");
        }
    }
    if result.is_empty() {
        bail!("no counters");
    }
    Ok(result)
}

fn colon_counters(text: &str) -> Result<BTreeMap<String, String>> {
    key_counters(&text.replace(':', ""))
}

fn interval_deltas(report: &mut HealthReport, split: usize, ms: f64) {
    let (before, after) = report.observations.split_at_mut(split);
    for current in after {
        let Some(old) = before.iter().find(|old| {
            old.source == current.source
                && old.scope == current.scope
                && old.values.get("kind") == current.values.get("kind")
        }) else {
            continue;
        };
        let kind = current.values.get("kind").cloned();
        let keys: &[&str] = match kind.as_deref() {
            Some("pressure") => &["some_total_us", "full_total_us"],
            Some("memory-cgroup") => &[
                "memory.events.oom",
                "memory.events.oom_kill",
                "memory.events.high",
                "memory.events.max",
                "memory.events.local.oom",
                "memory.events.local.oom_kill",
            ],
            Some("cpu-cgroup") => &[
                "cpu.stat.nr_periods",
                "cpu.stat.nr_throttled",
                "cpu.stat.throttled_usec",
                "cpu.stat.usage_usec",
            ],
            Some("process-sample") => &["minor_faults", "major_faults", "cpu_ticks"],
            Some("cpu-global") => &[
                "user", "nice", "system", "idle", "iowait", "irq", "softirq", "steal",
            ],
            Some("process-io") => &[
                "rchar",
                "wchar",
                "read_bytes",
                "write_bytes",
                "cancelled_write_bytes",
            ],
            Some("disk") => &[
                "reads",
                "writes",
                "read_sectors",
                "write_sectors",
                "read_ms",
                "write_ms",
                "weighted_ms",
            ],
            _ => continue,
        };
        let mut invalid = Vec::new();
        for &key in keys {
            if let Some(delta) = old
                .values
                .get(key)
                .and_then(|v| v.parse::<u64>().ok())
                .zip(current.values.get(key).and_then(|v| v.parse::<u64>().ok()))
                .and_then(|(a, b)| b.checked_sub(a))
            {
                current
                    .values
                    .insert(format!("{key}_delta"), delta.to_string());
            } else {
                invalid.push(key);
            }
        }
        current.interval_ms = Some(ms);
        current.values.insert(
            "interval_start_unix_ms".into(),
            old.observed_unix_ms.clone(),
        );
        if !invalid.is_empty() {
            current.values.insert(
                "unavailable_deltas".into(),
                format!("missing/reset counters: {}", invalid.join(",")),
            );
        }
        if kind.as_deref() == Some("process-sample") {
            #[cfg(unix)]
            {
                let hz = unsafe { libc::sysconf(libc::_SC_CLK_TCK) };
                if hz > 0 {
                    current
                        .values
                        .insert("clock_ticks_per_second".into(), hz.to_string());
                    if let Some(ticks) = current
                        .values
                        .get("cpu_ticks_delta")
                        .and_then(|v| v.parse::<u64>().ok())
                    {
                        current.values.insert(
                            "cpu_percent_one_logical_cpu".into(),
                            (ticks as f64 / hz as f64 / (ms / 1000.0) * 100.0).to_string(),
                        );
                    }
                }
            }
        }
        for key in [
            "minor_faults",
            "major_faults",
            "rchar",
            "wchar",
            "read_bytes",
            "write_bytes",
            "read_sectors",
            "write_sectors",
        ] {
            if let Some(delta) = current
                .values
                .get(&format!("{key}_delta"))
                .and_then(|v| v.parse::<u64>().ok())
            {
                current.values.insert(
                    format!("{key}_per_second"),
                    (delta as f64 / (ms / 1000.0)).to_string(),
                );
            }
        }
        if kind.as_deref() == Some("disk") {
            if let Some(delta) = current
                .values
                .get("weighted_ms_delta")
                .and_then(|v| v.parse::<u64>().ok())
            {
                current
                    .values
                    .insert("average_queue".into(), (delta as f64 / ms).to_string());
            }
            for operation in ["read", "write"] {
                let count = current
                    .values
                    .get(if operation == "read" {
                        "reads_delta"
                    } else {
                        "writes_delta"
                    })
                    .and_then(|v| v.parse::<u64>().ok());
                let time = current
                    .values
                    .get(&format!("{operation}_ms_delta"))
                    .and_then(|v| v.parse::<u64>().ok());
                if let Some((count, time)) = count.zip(time).filter(|(count, _)| *count > 0) {
                    current.values.insert(
                        format!("mean_{operation}_ms"),
                        (time as f64 / count as f64).to_string(),
                    );
                }
                if let Some(sectors) = current
                    .values
                    .get(&format!("{operation}_sectors_delta"))
                    .and_then(|v| v.parse::<u64>().ok())
                {
                    current.values.insert(
                        format!("{operation}_bytes_delta"),
                        (u128::from(sectors) * 512).to_string(),
                    );
                }
            }
        }
    }
    // Keep only the second sample and its explicit deltas; historical totals remain totals.
    report.observations.drain(..split);
}

fn global_cpu(text: &str) -> Result<BTreeMap<String, String>> {
    let mut fields = text
        .lines()
        .next()
        .context("missing aggregate CPU")?
        .split_whitespace();
    if fields.next() != Some("cpu") {
        bail!("missing aggregate CPU row");
    }
    let mut result = BTreeMap::new();
    for key in [
        "user", "nice", "system", "idle", "iowait", "irq", "softirq", "steal",
    ] {
        result.insert(
            key.into(),
            fields
                .next()
                .context("truncated CPU row")?
                .parse::<u64>()?
                .to_string(),
        );
    }
    Ok(result)
}

fn filesystems(report: &mut HealthReport, host: &str, at: &str) {
    let mounts = read("/proc/self/mountinfo", 4 * 1024 * 1024);
    match mounts {
        Ok(text) => {
            let mut count = 0;
            for line in text.lines().take(MAX_MOUNTS) {
                match storage::parse_mount(line) {
                    Ok(mut mount) => {
                        count += 1;
                        storage::fill_capacity(&mut mount);
                        let scope = format!(
                            "{host}; device={} root={} mount={} fs={}",
                            mount.device, mount.root, mount.mountpoint, mount.fs_type
                        );
                        let mut values = map(&[("read_only", mount.read_only.to_string())]);
                        for (key, value) in [
                            ("total_bytes", mount.total_bytes),
                            ("free_bytes", mount.free_bytes),
                            ("available_bytes", mount.available_bytes),
                            ("total_inodes", mount.total_inodes),
                            ("free_inodes", mount.free_inodes),
                        ] {
                            if let Some(value) = value {
                                values.insert(key.into(), value);
                            }
                        }
                        if let Some(note) = mount.capacity_note {
                            values.insert("capacity_note".into(), note.clone());
                            let status =
                                if note.contains("skipped") || note.contains("does not report") {
                                    CoverageStatus::Unsupported
                                } else if note.contains("Permission denied") {
                                    CoverageStatus::Denied
                                } else {
                                    CoverageStatus::Unknown
                                };
                            coverage(report, "inodes", status, &scope, &note);
                            coverage(report, "space-quotas", status, &scope, note);
                        }
                        for (id, valid) in [
                            ("inodes", values.contains_key("total_inodes")),
                            ("space-quotas", values.contains_key("total_bytes")),
                        ] {
                            if valid {
                                coverage(
                                    report,
                                    id,
                                    CoverageStatus::Observed,
                                    &scope,
                                    "statvfs snapshot; no growth trend or user/project quota measurement.",
                                );
                            }
                        }
                        push(
                            report,
                            "filesystem",
                            "statvfs + /proc/self/mountinfo",
                            at,
                            &scope,
                            values,
                        );
                    }
                    Err(e) => error(report, "space-quotas", "/proc/self/mountinfo", host, e),
                }
            }
            if text.lines().count() > MAX_MOUNTS {
                for id in ["inodes", "space-quotas"] {
                    coverage(
                        report,
                        id,
                        CoverageStatus::Partial,
                        host,
                        format!(
                            "Mount inventory capped at {MAX_MOUNTS}; omitted mounts uninspected."
                        ),
                    );
                }
            }
            if count == 0 {
                coverage(
                    report,
                    "inodes",
                    CoverageStatus::Unknown,
                    host,
                    "No usable mount rows.",
                );
            }
        }
        Err(e) => {
            error(report, "space-quotas", "/proc/self/mountinfo", host, e);
            coverage(
                report,
                "inodes",
                CoverageStatus::Unknown,
                host,
                "Mount table unavailable.",
            );
        }
    }
}

fn global_files(report: &mut HealthReport, at: &str) {
    let path = "/proc/sys/fs/file-nr";
    let values = read(path, 4096).and_then(|text| {
        let numbers = text
            .split_whitespace()
            .map(str::parse::<u64>)
            .collect::<std::result::Result<Vec<_>, _>>()?;
        if numbers.len() != 3 || numbers[1] > numbers[0] {
            bail!("invalid file-nr counters");
        }
        let maximum = read("/proc/sys/fs/file-max", 4096)?.trim().parse::<u64>()?;
        if maximum != numbers[2] {
            bail!("file-max changed or differs from file-nr maximum");
        }
        Ok(map(&[
            ("allocated", numbers[0].to_string()),
            ("unused", numbers[1].to_string()),
            ("used", (numbers[0] - numbers[1]).to_string()),
            ("maximum", maximum.to_string()),
        ]))
    });
    match values {
        Ok(values) => {
            push(
                report,
                "global-files",
                path,
                at,
                "global kernel file-description table",
                values,
            );
            coverage(
                report,
                "fd-ofd",
                CoverageStatus::Observed,
                "global kernel file-description table",
                "file-nr/file-max, not sum of per-process FDs; ENFILE needs observed errno.",
            );
        }
        Err(e) => error(
            report,
            "fd-ofd",
            path,
            "global kernel file-description table",
            e,
        ),
    }
}

fn disk_sample(report: &mut HealthReport, at: &str, scope: &str) {
    match read("/proc/diskstats", 1024 * 1024).and_then(|text| storage::parse_diskstats(&text)) {
        Ok(devices) => {
            let count = devices.len();
            for ((device, name), d) in devices.into_iter().take(64) {
                let values = map(&[
                    ("reads", d[0].to_string()),
                    ("writes", d[4].to_string()),
                    ("read_sectors", d[2].to_string()),
                    ("write_sectors", d[6].to_string()),
                    ("read_ms", d[3].to_string()),
                    ("write_ms", d[7].to_string()),
                    ("weighted_ms", d[10].to_string()),
                    ("in_flight", d[8].to_string()),
                ]);
                push(
                    report,
                    "disk",
                    "/proc/diskstats",
                    at,
                    &format!("visible kernel device={device} name={name}"),
                    values,
                );
            }
            coverage(
                report,
                "io",
                if count > 64 {
                    CoverageStatus::Partial
                } else {
                    CoverageStatus::Observed
                },
                scope,
                "At most 64 visible diskstats devices, two samples. Overlapping partitions/layers must not be summed. Queue estimate and completed-I/O mean latency are not saturation proofs or percentiles.",
            );
        }
        Err(e) => error(report, "io", "/proc/diskstats", scope, e),
    }
}

fn process_details(report: &mut HealthReport, scope: &str, at: &str) {
    let pid = report.target.as_ref().expect("selected target").pid;
    let dir = format!("/proc/{pid}");
    match read(format!("{dir}/status"), 65536) {
        Ok(text) => {
            let values = text
                .lines()
                .filter_map(|line| line.split_once(':'))
                .filter(|(k, _)| {
                    matches!(
                        *k,
                        "Cpus_allowed_list"
                            | "Mems_allowed_list"
                            | "VmRSS"
                            | "VmSize"
                            | "RssAnon"
                            | "RssFile"
                            | "RssShmem"
                            | "VmSwap"
                            | "Threads"
                            | "CapEff"
                            | "Uid"
                            | "Gid"
                    )
                })
                .map(|(k, v)| (k.into(), v.trim().into()))
                .collect();
            push(
                report,
                "process-context",
                &format!("{dir}/status"),
                at,
                scope,
                values,
            );
            coverage(
                report,
                "cpu",
                CoverageStatus::Observed,
                scope,
                "Affinity is a logical CPU set, not physical cores or effective cgroup CPU capacity. 100% thread CPU means one logical CPU; SMT siblings share resources.",
            );
        }
        Err(e) => error(report, "cpu", &format!("{dir}/status"), scope, e),
    }
    process_fds(report, &dir, scope, at);
    tasks(report, &dir, scope, at);
    for protocol in ["tcp", "tcp6"] {
        let path = format!("{dir}/net/{protocol}");
        match read(&path, 2 * 1024 * 1024) {
            Ok(text) => match tcp_counts(&text) {
                Ok(mut values) => {
                    let truncated = text.lines().skip(1).count() > MAX_SOCKETS;
                    values.insert("truncated".into(), truncated.to_string());
                    push(report, "tcp", &path, at, scope, values);
                    coverage(
                        report,
                        "tcp",
                        if truncated {
                            CoverageStatus::Partial
                        } else {
                            CoverageStatus::Observed
                        },
                        scope,
                        format!(
                            "{path}: at most {MAX_SOCKETS} namespace rows. Counts describe selected network namespace, not exclusive process ownership. Selected socket FD inode candidates are separate; snapshots race."
                        ),
                    );
                }
                Err(e) => error(report, "tcp", &path, scope, e),
            },
            Err(e) => error(report, "tcp", &path, scope, e),
        }
    }
}

fn process_fds(report: &mut HealthReport, dir: &str, scope: &str, at: &str) {
    let path = format!("{dir}/fd");
    let mut values = BTreeMap::new();
    match read(format!("{dir}/limits"), 65536).and_then(|text| {
        text.lines()
            .find_map(|l| l.strip_prefix("Max open files"))
            .and_then(|v| v.split_whitespace().next())
            .map(String::from)
            .context("open-file soft limit missing")
    }) {
        Ok(limit) => {
            values.insert("soft_limit".into(), limit);
        }
        Err(e) => error(report, "fd-ofd", &format!("{dir}/limits"), scope, e),
    }
    match fs::read_dir(&path) {
        Ok(mut entries) => {
            let mut count = 0;
            let mut metadata_unknown = 0;
            let mut sockets = 0;
            let mut unlinked = 0;
            for entry in entries.by_ref().take(MAX_FDS) {
                match entry {
                    Ok(entry) => {
                        let Ok(fd) = entry.file_name().to_string_lossy().parse::<u32>() else {
                            continue;
                        };
                        count += 1;
                        match fs::metadata(entry.path()) {
                            Ok(meta) => {
                                #[cfg(unix)]
                                {
                                    use std::os::unix::fs::{FileTypeExt, MetadataExt};
                                    if meta.file_type().is_socket() {
                                        sockets += 1;
                                        if sockets <= 32 {
                                            push(
                                                report,
                                                "socket-candidate",
                                                &entry.path().display().to_string(),
                                                at,
                                                scope,
                                                map(&[
                                                    ("fd", fd.to_string()),
                                                    ("inode", meta.ino().to_string()),
                                                    ("device", meta.dev().to_string()),
                                                ]),
                                            );
                                        }
                                    }
                                    if meta.is_file() && meta.nlink() == 0 {
                                        unlinked += 1;
                                        if unlinked <= 32 {
                                            push(
                                                report,
                                                "unlinked-open",
                                                &entry.path().display().to_string(),
                                                at,
                                                scope,
                                                map(&[
                                                    ("fd", fd.to_string()),
                                                    ("inode", meta.ino().to_string()),
                                                    ("device", meta.dev().to_string()),
                                                    ("nlink", "0".into()),
                                                ]),
                                            );
                                        }
                                    }
                                }
                            }
                            Err(e) => {
                                metadata_unknown += 1;
                                if metadata_unknown <= 4 {
                                    error(
                                        report,
                                        "deleted-open",
                                        &entry.path().display().to_string(),
                                        scope,
                                        e.into(),
                                    );
                                }
                            }
                        }
                    }
                    Err(e) => {
                        metadata_unknown += 1;
                        if metadata_unknown <= 4 {
                            error(report, "fd-ofd", &path, scope, e.into());
                        }
                    }
                }
            }
            let truncated = entries.next().is_some();
            values.extend(map(&[
                ("count", count.to_string()),
                ("truncated", truncated.to_string()),
                ("metadata_unknown", metadata_unknown.to_string()),
                ("unlinked_regular_fds", unlinked.to_string()),
                ("socket_candidate_fds", sockets.to_string()),
            ]));
            push(report, "process-fds", &path, at, scope, values);
            let status = if truncated || metadata_unknown > 0 {
                CoverageStatus::Partial
            } else {
                CoverageStatus::Observed
            };
            for id in ["fd-ofd", "deleted-open"] {
                coverage(
                    report,
                    id,
                    status,
                    scope,
                    format!(
                        "At most {MAX_FDS} selected-process FDs; {count} entries, {metadata_unknown} unavailable metadata; truncated={truncated}. At most 32 unlinked and 32 socket details; no reclaimable-byte estimate or OFD sharing inference."
                    ),
                );
            }
        }
        Err(e) => {
            error(report, "fd-ofd", &path, scope, e.into());
            coverage(
                report,
                "deleted-open",
                CoverageStatus::Unknown,
                scope,
                "FD directory unavailable; no unlink evidence.",
            );
        }
    }
}

fn tasks(report: &mut HealthReport, dir: &str, scope: &str, at: &str) {
    let path = format!("{dir}/task");
    match fs::read_dir(&path) {
        Ok(mut entries) => {
            let mut observed = 0;
            let mut unknown = 0;
            for entry in entries.by_ref().take(MAX_THREADS) {
                let result = entry.map_err(anyhow::Error::from).and_then(|e| {
                    let tid: u32 = e.file_name().to_string_lossy().parse()?;
                    let path = e.path().join("stat");
                    Ok((
                        path.display().to_string(),
                        process_stat(tid, &read(path, 65536)?)?,
                    ))
                });
                match result {
                    Ok((source, values)) => {
                        observed += 1;
                        push(report, "task-state", &source, at, scope, values);
                    }
                    Err(e) => {
                        unknown += 1;
                        if unknown <= 4 {
                            error(report, "process-states", &path, scope, e);
                        }
                    }
                }
            }
            let truncated = entries.next().is_some();
            coverage(
                report,
                "process-states",
                if unknown > 0 || truncated {
                    CoverageStatus::Partial
                } else {
                    CoverageStatus::Observed
                },
                scope,
                format!(
                    "Selected process only: {observed} task snapshots; at most {MAX_THREADS}; {unknown} unavailable; truncated={truncated}. No global process scan or persistence claim."
                ),
            );
        }
        Err(e) => error(report, "process-states", &path, scope, e.into()),
    }
}

fn tcp_counts(text: &str) -> Result<BTreeMap<String, String>> {
    let mut counts: BTreeMap<String, u64> =
        ["time_wait", "close_wait", "established", "listen", "other"]
            .into_iter()
            .map(|state| (state.into(), 0))
            .collect();
    for line in text.lines().skip(1).take(MAX_SOCKETS) {
        let fields: Vec<_> = line.split_whitespace().collect();
        if fields.len() < 10 {
            return Err(anyhow!("truncated TCP row"));
        }
        let state = match fields[3] {
            "06" => "time_wait",
            "08" => "close_wait",
            "01" => "established",
            "0A" => "listen",
            _ => "other",
        };
        *counts.entry(state.into()).or_default() += 1;
    }
    Ok(counts
        .into_iter()
        .map(|(k, v)| (k, v.to_string()))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tcp_snapshot_counts_lifecycle_without_ownership_claims() {
        let counts = tcp_counts("header\n0: A B 06 0 0 0 0 0 0\n1: A B 08 0 0 0 0 0 19").unwrap();
        assert_eq!(counts["time_wait"], "1");
        assert_eq!(counts["close_wait"], "1");
        assert!(tcp_counts("header\nbad").is_err());
    }
    #[test]
    fn errno_classification_is_exact_and_read_only_is_not_a_mount_alarm() {
        assert_eq!(errno_name(libc::EACCES), Some("EACCES"));
        assert_eq!(errno_name(libc::EPERM), Some("EPERM"));
        assert_eq!(errno_name(libc::EROFS), Some("EROFS"));
        assert_eq!(errno_name(libc::ENOENT), None);
    }

    fn fixture_report(observations: Vec<Evidence>) -> HealthReport {
        HealthReport {
            schema_version: 1,
            captured_unix_ms: "1".into(),
            interval_ms: 100.0,
            target: None,
            observations,
            findings: vec![],
            coverage: vec![],
            limitations: vec![],
        }
    }

    #[test]
    fn deltas_reject_resets_and_keep_cpu_and_memory_cgroup_sources_separate() {
        let make = |kind: &str, pairs: &[(&str, String)]| {
            let mut values = map(pairs);
            values.insert("kind".into(), kind.into());
            evidence(
                "rooted cgroup-v2 files",
                "1",
                None,
                "same-node-dev-inode",
                values,
            )
        };
        let mut report = fixture_report(vec![
            make("memory-cgroup", &[("memory.events.oom_kill", "9".into())]),
            make("cpu-cgroup", &[("cpu.stat.nr_throttled", "3".into())]),
            make("memory-cgroup", &[("memory.events.oom_kill", "2".into())]),
            make("cpu-cgroup", &[("cpu.stat.nr_throttled", "4".into())]),
        ]);
        interval_deltas(&mut report, 2, 100.0);
        assert_eq!(report.observations.len(), 2);
        assert!(
            !report.observations[0]
                .values
                .contains_key("memory.events.oom_kill_delta")
        );
        assert!(report.observations[0].values["unavailable_deltas"].contains("reset"));
        assert_eq!(
            report.observations[1].values["cpu.stat.nr_throttled_delta"],
            "1"
        );
    }

    #[test]
    fn permission_denial_is_unknown_coverage_with_actual_errno_not_zero() {
        let mut report = fixture_report(vec![]);
        error(
            &mut report,
            "memory",
            "/proc/42/smaps_rollup",
            "fixture",
            std::io::Error::from_raw_os_error(libc::EACCES).into(),
        );
        assert_eq!(report.coverage[0].status, CoverageStatus::Denied);
        assert_eq!(report.observations[0].values["errno"], "EACCES");
        assert!(!report.observations[0].values.contains_key("memory.current"));
        let mut report = fixture_report(vec![]);
        error(
            &mut report,
            "cpu",
            "unsupported fixture",
            "fixture",
            std::io::Error::from_raw_os_error(libc::EOPNOTSUPP).into(),
        );
        assert_eq!(report.coverage[0].status, CoverageStatus::Unsupported);
    }

    #[cfg(target_os = "linux")]
    fn isolated() {
        assert_eq!(
            std::env::var("LINUXSCOPE_ISOLATED_TEST").as_deref(),
            Ok("1"),
            "native positive fixtures must run in the explicitly isolated Docker test container"
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires isolated Docker; opens only private loopback sockets and own temporary file"]
    fn linux_native_selected_unlinked_tcp_and_coverage() {
        use std::{
            io::Read,
            net::{TcpListener, TcpStream},
        };
        isolated();
        let retained = tempfile::NamedTempFile::new().unwrap();
        fs::remove_file(retained.path()).unwrap();
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (mut accepted, _) = listener.accept().unwrap();
        accepted
            .set_read_timeout(Some(Duration::from_secs(1)))
            .unwrap();
        drop(client);
        assert_eq!(accepted.read(&mut [0u8; 1]).unwrap(), 0);
        let report = super::super::inspect(
            HealthOptions {
                pid: Some(std::process::id()),
                interval: Duration::from_millis(100),
            },
            None,
        )
        .unwrap();
        assert!(
            report
                .findings
                .iter()
                .any(|f| f.concept_id == "deleted-open")
        );
        assert!(
            report
                .findings
                .iter()
                .any(|f| f.concept_id == "tcp" && f.title.contains("CLOSE_WAIT"))
        );
        assert!(report.observations.iter().any(|e| {
            e.values.get("kind").is_some_and(|k| k == "process-sample")
                && e.values.contains_key("minor_faults_delta")
        }));
        for id in [
            "inodes",
            "space-quotas",
            "deleted-open",
            "fd-ofd",
            "memory",
            "cpu",
            "io",
            "tcp",
            "process-states",
            "permissions",
        ] {
            assert!(report.coverage.iter().any(|c| c.concept_id == id), "{id}");
        }
        serde_json::to_string(&report).unwrap();
        println!(
            "native smoke: {} observations, {} findings, {} coverage records",
            report.observations.len(),
            report.findings.len(),
            report.coverage.len()
        );
        for c in report
            .coverage
            .iter()
            .filter(|c| c.scope.contains("cgroup") || c.detail.contains("cgroup"))
        {
            println!("cgroup coverage {:?}: {}", c.status, c.detail);
        }
    }

    #[cfg(target_os = "linux")]
    fn private_tmpfs(path: &str) {
        isolated();
        let mounts = read("/proc/self/mountinfo", 4 * 1024 * 1024).unwrap();
        let mut mount = mounts
            .lines()
            .filter_map(|line| storage::parse_mount(line).ok())
            .find(|m| m.mountpoint == path && m.fs_type == "tmpfs")
            .expect("explicit private tmpfs mount required");
        storage::fill_capacity(&mut mount);
        assert!(mount.total_bytes.unwrap().parse::<u64>().unwrap() <= 65536);
        assert!(mount.total_inodes.unwrap().parse::<u64>().unwrap() <= 64);
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires /health-inodes and /health-bytes private Docker tmpfs mounts, <=64KiB and <=64 inodes"]
    fn linux_native_tiny_tmpfs_inode_and_byte_exhaustion() {
        use std::io::Write;
        private_tmpfs("/health-inodes");
        private_tmpfs("/health-bytes");
        let directory = tempfile::tempdir_in("/health-inodes").unwrap();
        let mut exhausted = false;
        for index in 0..64 {
            match fs::File::create(directory.path().join(format!("owned-{index}"))) {
                Ok(_) => {}
                Err(e) => {
                    assert_eq!(e.raw_os_error(), Some(libc::ENOSPC));
                    exhausted = true;
                    break;
                }
            }
        }
        assert!(exhausted, "bounded private inode fixture must reach ENOSPC");
        let mut bytes = tempfile::NamedTempFile::new_in("/health-bytes").unwrap();
        let error = bytes.as_file_mut().write_all(&[0u8; 131072]).unwrap_err();
        assert_eq!(error.raw_os_error(), Some(libc::ENOSPC));
        let report = super::super::inspect(
            HealthOptions {
                pid: None,
                interval: Duration::from_millis(50),
            },
            None,
        )
        .unwrap();
        assert!(report.findings.iter().any(|f| f.concept_id == "inodes"
            && f.severity == Severity::Critical
            && f.evidence[0].scope.contains("/health-inodes")));
        assert!(
            report
                .findings
                .iter()
                .any(|f| f.concept_id == "space-quotas"
                    && f.severity == Severity::Critical
                    && f.evidence[0].scope.contains("/health-bytes"))
        );
        assert!(
            report
                .coverage
                .iter()
                .any(|c| c.status == CoverageStatus::NotSelected)
        );
        println!(
            "native private tmpfs: inode ENOSPC and byte ENOSPC observed; both real findings retained"
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires isolated Docker; creates and reaps only its own short-lived child"]
    fn linux_native_own_zombie_snapshot() {
        isolated();
        // After fork in a multithreaded test runner the child uses only async-signal-safe _exit.
        let pid = unsafe { libc::fork() };
        assert!(pid >= 0);
        if pid == 0 {
            unsafe { libc::_exit(0) }
        }
        struct Reap(i32);
        impl Drop for Reap {
            fn drop(&mut self) {
                unsafe {
                    libc::waitpid(self.0, std::ptr::null_mut(), 0);
                }
            }
        }
        let _reap = Reap(pid);
        let deadline = Instant::now() + Duration::from_secs(2);
        loop {
            let text = read(format!("/proc/{pid}/stat"), 65536).unwrap();
            if process_stat(pid as u32, &text).unwrap()["state"] == "Z" {
                break;
            }
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(10));
        }
        let report = super::super::inspect(
            HealthOptions {
                pid: Some(pid as u32),
                interval: Duration::from_millis(50),
            },
            None,
        )
        .unwrap();
        assert!(
            report
                .findings
                .iter()
                .any(|f| f.concept_id == "process-states"
                    && f.title.contains("Zombie")
                    && f.severity == Severity::Info)
        );
        println!(
            "native own zombie observed without persistence or running CPU/RAM claims; child reaped"
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "helper invoked only by private FD-limit native test subprocess"]
    fn linux_native_fd_child() {
        use std::io::Write;
        isolated();
        let Ok(marker) = std::env::var("LINUXSCOPE_HEALTH_FD_MARKER") else {
            return;
        };
        let mut marker = fs::File::create(marker).unwrap();
        let mut limit = libc::rlimit {
            rlim_cur: 0,
            rlim_max: 0,
        };
        assert_eq!(
            unsafe { libc::getrlimit(libc::RLIMIT_NOFILE, &mut limit) },
            0
        );
        limit.rlim_cur = limit.rlim_cur.min(32);
        assert_eq!(unsafe { libc::setrlimit(libc::RLIMIT_NOFILE, &limit) }, 0);
        let mut retained = Vec::new();
        loop {
            match fs::File::open("/dev/null") {
                Ok(file) => retained.push(file),
                Err(e) => {
                    assert_eq!(e.raw_os_error(), Some(libc::EMFILE));
                    break;
                }
            }
        }
        marker
            .write_all(b"EMFILE observed in this private child")
            .unwrap();
        std::thread::sleep(Duration::from_secs(4));
        drop(retained);
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires isolated Docker; lowers only a private child process soft FD limit"]
    fn linux_native_own_fd_limit() {
        isolated();
        let directory = tempfile::tempdir().unwrap();
        let marker = directory.path().join("ready");
        let child = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "health::collect::tests::linux_native_fd_child",
                "--ignored",
                "--nocapture",
            ])
            .env("LINUXSCOPE_HEALTH_FD_MARKER", &marker)
            .spawn()
            .unwrap();
        struct Child(std::process::Child);
        impl Drop for Child {
            fn drop(&mut self) {
                let _ = self.0.kill();
                let _ = self.0.wait();
            }
        }
        let child = Child(child);
        let deadline = Instant::now() + Duration::from_secs(3);
        while !fs::read_to_string(&marker).is_ok_and(|s| s.contains("EMFILE")) {
            assert!(
                Instant::now() < deadline,
                "private child did not reach its own FD limit"
            );
            std::thread::sleep(Duration::from_millis(20));
        }
        let report = super::super::inspect(
            HealthOptions {
                pid: Some(child.0.id()),
                interval: Duration::from_millis(50),
            },
            None,
        )
        .unwrap();
        assert!(
            report
                .findings
                .iter()
                .any(|f| f.concept_id == "fd-ofd" && f.title.contains("Selected-process"))
        );
        println!(
            "native own child: EMFILE reached only in child; matching process FD-headroom finding"
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    #[ignore = "requires isolated Docker --cpus=0.5; bounded busy work only inside container quota"]
    fn linux_native_own_cgroup_cpu_interval() {
        isolated();
        let worker = std::thread::spawn(|| {
            let until = Instant::now() + Duration::from_secs(1);
            while Instant::now() < until {
                std::hint::spin_loop();
            }
        });
        let report = super::super::inspect(
            HealthOptions {
                pid: Some(std::process::id()),
                interval: Duration::from_millis(400),
            },
            None,
        )
        .unwrap();
        worker.join().unwrap();
        assert!(
            report.observations.iter().any(|e| e
                .values
                .get("kind")
                .is_some_and(|k| k == "cpu-cgroup")
                && e.values
                    .get("cpu.stat.nr_throttled_delta")
                    .and_then(|v| v.parse::<u64>().ok())
                    .is_some_and(|v| v > 0)),
            "private Docker CPU quota must expose interval throttling, not only an old total"
        );
        assert!(
            report
                .findings
                .iter()
                .any(|f| f.concept_id == "cpu" && f.title.contains("throttling"))
        );
        println!(
            "native own cgroup: finite Docker quota and monotonic interval throttling observed"
        );
    }
}
