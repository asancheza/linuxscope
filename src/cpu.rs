use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs,
    path::Path,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

#[derive(Debug, Serialize)]
pub struct CpuReport {
    pub captured_unix_ms: u128,
    pub interval_ms: f64,
    pub logical_cpus: usize,
    pub cpus: Vec<CpuUsage>,
    pub context_switches_per_second: Option<f64>,
    pub pid: Option<u32>,
    pub process_start_ticks: Option<String>,
    pub threads: Option<Vec<ThreadUsage>>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct CpuUsage {
    pub name: String,
    pub busy_percent: Option<f64>,
    pub user_percent: Option<f64>,
    pub system_percent: Option<f64>,
    pub idle_percent: Option<f64>,
    pub iowait_percent: Option<f64>,
    pub steal_percent: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct ThreadUsage {
    pub tid: u32,
    pub start_ticks: String,
    pub name: String,
    pub state: String,
    pub cpu_percent: Option<f64>,
    pub last_cpu: i32,
    pub allowed_cpus: Option<String>,
    pub nice: i64,
    pub voluntary_switches_per_second: Option<f64>,
    pub involuntary_switches_per_second: Option<f64>,
    pub wait_channel: Option<String>,
}

#[derive(Debug)]
struct RawThread {
    tid: u32,
    start: u64,
    ticks: u64,
    name: String,
    state: String,
    last_cpu: i32,
    nice: i64,
    at: Instant,
    allowed: Option<String>,
    voluntary: Option<u64>,
    involuntary: Option<u64>,
    wait: Option<String>,
}

struct Sample {
    cpus: BTreeMap<String, [u64; 8]>,
    switches: Option<u64>,
    at: Instant,
    process_start: Option<u64>,
    threads: Option<BTreeMap<u32, RawThread>>,
}

pub fn sample(pid: Option<u32>, interval: Duration) -> Result<CpuReport> {
    if !cfg!(target_os = "linux") {
        bail!("CPU/thread inspection requires Linux /proc; no simulated data is substituted");
    }
    if !(Duration::from_millis(50)..=Duration::from_secs(2)).contains(&interval) {
        bail!("CPU sampling interval must be between 50 and 2000 milliseconds");
    }
    let ticks = unsafe { libc::sysconf(libc::_SC_CLK_TCK) };
    if ticks <= 0 {
        bail!("cannot determine kernel clock ticks per second");
    }
    let root = Path::new("/proc");
    let mut warnings = Vec::new();
    let before = capture(root, pid, &mut warnings)?;
    std::thread::sleep(interval);
    let after = capture(root, pid, &mut warnings)?;
    if before.process_start != after.process_start {
        bail!("selected PID was reused during CPU sampling; retry");
    }
    let seconds = after.at.duration_since(before.at).as_secs_f64();
    let mut cpus: Vec<_> = after
        .cpus
        .iter()
        .map(|(name, counters)| {
            let usage = cpu_delta(name, before.cpus.get(name), counters);
            if usage.busy_percent.is_none() {
                warnings.push(format!(
                    "{name}: no valid CPU interval (new CPU, unchanged or decreasing counters)"
                ));
            }
            usage
        })
        .collect();
    cpus.sort_by(|a, b| {
        a.name
            .len()
            .cmp(&b.name.len())
            .then_with(|| a.name.cmp(&b.name))
    });
    if before.cpus.keys().ne(after.cpus.keys()) {
        warnings.push("CPU inventory changed during sampling (possible hotplug)".into());
    }
    let context_switches_per_second = rate(before.switches, after.switches, seconds);
    if context_switches_per_second.is_none() {
        warnings.push("system context-switch rate unavailable or counters reset".into());
    }
    let threads = after.threads.map(|threads| {
        threads
            .into_values()
            .map(|thread| {
                let previous = before
                    .threads
                    .as_ref()
                    .and_then(|threads| threads.get(&thread.tid))
                    .filter(|old| old.start == thread.start);
                let elapsed = previous.map(|old| thread.at.duration_since(old.at).as_secs_f64());
                let cpu_percent = previous.zip(elapsed).and_then(|(old, elapsed)| {
                    rate(Some(old.ticks), Some(thread.ticks), elapsed)
                        .map(|ticks_per_second| ticks_per_second / ticks as f64 * 100.0)
                });
                if cpu_percent.is_none() {
                    warnings.push(format!(
                        "TID {}: CPU rate unavailable (new/reused thread or counter reset)",
                        thread.tid
                    ));
                }
                ThreadUsage {
                    tid: thread.tid,
                    start_ticks: thread.start.to_string(),
                    name: thread.name,
                    state: thread.state,
                    cpu_percent,
                    last_cpu: thread.last_cpu,
                    allowed_cpus: thread.allowed,
                    nice: thread.nice,
                    voluntary_switches_per_second: previous
                        .zip(elapsed)
                        .and_then(|(old, elapsed)| rate(old.voluntary, thread.voluntary, elapsed)),
                    involuntary_switches_per_second: previous.zip(elapsed).and_then(
                        |(old, elapsed)| rate(old.involuntary, thread.involuntary, elapsed),
                    ),
                    wait_channel: thread.wait,
                }
            })
            .collect()
    });
    warnings.sort();
    warnings.dedup();
    Ok(CpuReport {
        captured_unix_ms: SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis(),
        interval_ms: seconds * 1000.0,
        logical_cpus: after.cpus.len().saturating_sub(1),
        cpus,
        context_switches_per_second,
        pid,
        process_start_ticks: after.process_start.map(|ticks| ticks.to_string()),
        threads,
        warnings,
    })
}

fn rate(before: Option<u64>, after: Option<u64>, seconds: f64) -> Option<f64> {
    if !seconds.is_finite() || seconds <= 0.0 {
        return None;
    }
    Some(after?.checked_sub(before?)? as f64 / seconds)
}

fn cpu_delta(name: &str, before: Option<&[u64; 8]>, after: &[u64; 8]) -> CpuUsage {
    let deltas = before.and_then(|before| {
        let mut delta = [0; 8];
        for i in 0..8 {
            delta[i] = after[i].checked_sub(before[i])?;
        }
        let total: u128 = delta.iter().map(|n| u128::from(*n)).sum();
        (total > 0).then(|| delta.map(|n| n as f64 / total as f64 * 100.0))
    });
    CpuUsage {
        name: name.into(),
        busy_percent: deltas.map(|d| d[0] + d[1] + d[2] + d[5] + d[6]),
        user_percent: deltas.map(|d| d[0] + d[1]),
        system_percent: deltas.map(|d| d[2] + d[5] + d[6]),
        idle_percent: deltas.map(|d| d[3]),
        iowait_percent: deltas.map(|d| d[4]),
        steal_percent: deltas.map(|d| d[7]),
    }
}

fn parse_cpus(text: &str) -> Result<BTreeMap<String, [u64; 8]>> {
    let mut cpus = BTreeMap::new();
    for line in text.lines() {
        let mut fields = line.split_whitespace();
        let Some(name) = fields.next() else { continue };
        if name != "cpu"
            && !name
                .strip_prefix("cpu")
                .is_some_and(|id| !id.is_empty() && id.bytes().all(|c| c.is_ascii_digit()))
        {
            continue;
        }
        let values = fields
            .take(8)
            .map(str::parse)
            .collect::<Result<Vec<u64>, _>>()?;
        // guest and guest_nice are already included in user/nice; never add them again.
        let counters = values
            .try_into()
            .map_err(|_| anyhow::anyhow!("truncated CPU counters for {name}"))?;
        cpus.insert(name.to_owned(), counters);
    }
    if !cpus.contains_key("cpu") {
        bail!("missing aggregate CPU counters");
    }
    Ok(cpus)
}

fn stat_fields(text: &str, id: u32) -> Result<(&str, Vec<&str>)> {
    let open = text.find('(').context("missing task name")?;
    let close = text.rfind(')').context("unterminated task name")?;
    if close <= open || text[..open].trim().parse::<u32>()? != id {
        bail!("invalid task identity");
    }
    let fields: Vec<_> = text[close + 1..].split_whitespace().collect();
    if fields.len() < 37 {
        bail!("truncated task stat for {id}");
    }
    Ok((&text[open + 1..close], fields))
}

fn parse_thread(text: &str, tid: u32) -> Result<RawThread> {
    let (name, f) = stat_fields(text, tid)?;
    Ok(RawThread {
        tid,
        start: f[19].parse()?,
        ticks: f[11]
            .parse::<u64>()?
            .checked_add(f[12].parse()?)
            .context("thread CPU time overflow")?,
        name: name.into(),
        state: f[0].into(),
        last_cpu: f[36].parse()?,
        nice: f[16].parse()?,
        at: Instant::now(),
        allowed: None,
        voluntary: None,
        involuntary: None,
        wait: None,
    })
}

fn capture(root: &Path, pid: Option<u32>, warnings: &mut Vec<String>) -> Result<Sample> {
    let text = fs::read_to_string(root.join("stat")).context("reading system CPU counters")?;
    let at = Instant::now();
    let cpus = parse_cpus(&text)?;
    let switches = text
        .lines()
        .find_map(|line| line.strip_prefix("ctxt "))
        .map(str::trim)
        .map(str::parse)
        .transpose()?;
    let mut sample = Sample {
        cpus,
        switches,
        at,
        process_start: None,
        threads: None,
    };
    let Some(pid) = pid else { return Ok(sample) };
    let dir = root.join(pid.to_string());
    let process_stat = fs::read_to_string(dir.join("stat"))
        .with_context(|| format!("reading PID {pid} identity"))?;
    sample.process_start = Some(stat_fields(&process_stat, pid)?.1[19].parse()?);
    let entries = match fs::read_dir(dir.join("task")) {
        Ok(entries) => entries,
        Err(error) => {
            warnings.push(format!("PID {pid} threads unavailable: {error}"));
            return Ok(sample);
        }
    };
    let mut threads = BTreeMap::new();
    for entry in entries {
        let entry = entry.context("listing threads")?;
        let Ok(tid) = entry.file_name().to_string_lossy().parse::<u32>() else {
            continue;
        };
        let mut thread = match fs::read_to_string(entry.path().join("stat"))
            .map_err(anyhow::Error::from)
            .and_then(|text| parse_thread(&text, tid))
        {
            Ok(thread) => thread,
            Err(error) => {
                warnings.push(format!("TID {tid} stat unavailable: {error:#}"));
                continue;
            }
        };
        match fs::read_to_string(entry.path().join("status")) {
            Ok(status) => {
                let value = |key| {
                    status
                        .lines()
                        .find_map(|line| line.strip_prefix(key))
                        .map(str::trim)
                };
                thread.allowed = value("Cpus_allowed_list:").map(String::from);
                for (key, target) in [
                    ("voluntary_ctxt_switches:", &mut thread.voluntary),
                    ("nonvoluntary_ctxt_switches:", &mut thread.involuntary),
                ] {
                    match value(key).map(str::parse).transpose() {
                        Ok(Some(n)) => *target = Some(n),
                        result => warnings.push(format!("TID {tid} {key} unavailable: {result:?}")),
                    }
                }
                if thread.allowed.is_none() {
                    warnings.push(format!("TID {tid} allowed CPU list unavailable"));
                }
            }
            Err(error) => warnings.push(format!("TID {tid} status unavailable: {error}")),
        }
        match fs::read_to_string(entry.path().join("wchan")) {
            Ok(wait) => {
                let wait = wait.trim();
                if !wait.is_empty() && wait != "0" {
                    thread.wait = Some(wait.into());
                }
            }
            Err(error) => warnings.push(format!("TID {tid} wait channel unavailable: {error}")),
        }
        let verify = fs::read_to_string(entry.path().join("stat"))
            .map_err(anyhow::Error::from)
            .and_then(|text| parse_thread(&text, tid));
        if !verify.is_ok_and(|after| after.start == thread.start) {
            warnings.push(format!(
                "TID {tid} exited/changed during collection; omitted"
            ));
            continue;
        }
        threads.insert(tid, thread);
    }
    let verify = fs::read_to_string(dir.join("stat")).context("rechecking process identity")?;
    let start: u64 = stat_fields(&verify, pid)?.1[19].parse()?;
    if sample.process_start != Some(start) {
        bail!("PID {pid} changed while collecting threads");
    }
    sample.threads = Some(threads);
    Ok(sample)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_intervals_separate_iowait_and_steal_without_double_counting_guests() {
        let before = parse_cpus("cpu 10 0 10 70 5 0 0 5 9 2\ncpu0 10 0 10 70 5 0 0 5").unwrap();
        let after = parse_cpus("cpu 50 0 30 90 15 0 0 15 39 5\ncpu0 50 0 30 90 15 0 0 15").unwrap();
        let usage = cpu_delta("cpu", before.get("cpu"), &after["cpu"]);
        assert_eq!(usage.busy_percent, Some(60.0));
        assert_eq!(usage.iowait_percent, Some(10.0));
        assert_eq!(usage.steal_percent, Some(10.0));
        assert_eq!(usage.idle_percent, Some(20.0));
        let reset = cpu_delta("cpu", after.get("cpu"), &before["cpu"]);
        assert!(reset.busy_percent.is_none());
        assert!(
            cpu_delta("cpu", before.get("cpu"), &before["cpu"])
                .busy_percent
                .is_none()
        );
        assert!(
            cpu_delta("cpu1", None, &after["cpu"])
                .busy_percent
                .is_none()
        );
        assert!(parse_cpus("cpu 1 2 3").is_err());
    }

    #[test]
    fn parses_thread_names_cpu_identity_and_counter_resets() {
        let mut fields = vec!["0"; 37];
        fields[0] = "R";
        fields[11] = "75";
        fields[12] = "25";
        fields[16] = "-5";
        fields[19] = "900";
        fields[36] = "7";
        let stat = format!("42 (worker ) (one)) {}", fields.join(" "));
        let thread = parse_thread(&stat, 42).unwrap();
        assert_eq!(thread.name, "worker ) (one)");
        assert_eq!(
            (thread.start, thread.ticks, thread.last_cpu, thread.nice),
            (900, 100, 7, -5)
        );
        assert!(parse_thread(&stat, 43).is_err());
        assert_eq!(rate(Some(100), Some(150), 0.5), Some(100.0));
        assert_eq!(rate(Some(100), Some(99), 0.5), None);
        assert_eq!(rate(None, Some(99), 0.5), None);
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn samples_real_threads_and_logical_cpus() {
        let worker = std::thread::Builder::new()
            .name("scope-worker".into())
            .spawn(|| {
                std::thread::sleep(Duration::from_secs(1));
            })
            .unwrap();
        let report = sample(Some(std::process::id()), Duration::from_millis(100)).unwrap();
        assert!(report.logical_cpus > 0);
        assert!(report.interval_ms >= 100.0);
        let threads = report.threads.unwrap();
        let worker_thread = threads.iter().find(|t| t.name == "scope-worker").unwrap();
        assert!(
            worker_thread
                .allowed_cpus
                .as_ref()
                .is_some_and(|list| !list.is_empty())
        );
        assert!(worker_thread.cpu_percent.is_some());
        assert!(report.cpus.iter().any(|cpu| cpu.busy_percent.is_some()));
        worker.join().unwrap();
    }
}
