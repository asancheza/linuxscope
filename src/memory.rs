use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{collections::BTreeMap, fs, path::Path};
use std::{
    io::{BufRead, BufReader, Read},
    time::{Duration, Instant},
};

#[path = "memory_cgroup.rs"]
mod cgroup;
use crate::resource_io;
pub use cgroup::CgroupMemory;
pub(crate) use cgroup::{HealthCgroup, collect_health};

#[derive(Debug, Serialize)]
pub struct MemoryReport {
    pub pid: Option<u32>,
    pub process_start_ticks: Option<String>,
    pub host_bytes: BTreeMap<String, String>,
    pub process_bytes: Option<BTreeMap<String, String>>,
    pub rollup_bytes: Option<BTreeMap<String, String>>,
    pub mappings: Option<Vec<Mapping>>,
    pub regions: Option<RegionReport>,
    pub pressure: Option<Pressure>,
    pub cgroup: Option<CgroupMemory>,
    pub fault_rates: Option<FaultRates>,
    pub warnings: Vec<String>,
    pub note: String,
}

#[derive(Debug, Serialize)]
pub struct Pressure {
    pub some: PressureLine,
    pub full: Option<PressureLine>,
}

#[derive(Debug, Serialize)]
pub struct PressureLine {
    pub avg10: f64,
    pub avg60: f64,
    pub avg300: f64,
    pub total_us: String,
}

#[derive(Debug, Serialize)]
pub struct FaultRates {
    pub interval_ms: f64,
    pub minor_faults: String,
    pub major_faults: String,
    pub minor_per_second: Option<f64>,
    pub major_per_second: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct RegionReport {
    pub regions: Vec<RegionResidency>,
    pub partial: bool,
    pub bytes_read: usize,
    pub max_regions: usize,
    pub max_bytes: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct RegionResidency {
    pub mapping: Mapping,
    pub bytes: BTreeMap<String, String>,
}

/// Bounded defaults keep per-region inspection distinct from the maps inventory.
#[derive(Debug, Clone, Copy)]
pub struct MemoryLimits {
    pub max_regions: usize,
    pub max_smaps_bytes: usize,
}

impl Default for MemoryLimits {
    fn default() -> Self {
        Self {
            max_regions: 1024,
            max_smaps_bytes: 8 * 1024 * 1024,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct Mapping {
    pub start: String,
    pub end: String,
    pub size_bytes: String,
    pub permissions: String,
    pub offset: String,
    pub device: String,
    pub inode: String,
    pub path: String,
    pub kind: String,
}

pub fn inspect(pid: Option<u32>) -> Result<MemoryReport> {
    inspect_with_limits(pid, MemoryLimits::default())
}

pub fn inspect_with_limits(pid: Option<u32>, limits: MemoryLimits) -> Result<MemoryReport> {
    if !cfg!(target_os = "linux") {
        bail!("memory inspection requires Linux /proc");
    }
    if limits.max_regions == 0
        || limits.max_regions > 4096
        || limits.max_smaps_bytes < 1024
        || limits.max_smaps_bytes > 16 * 1024 * 1024
    {
        bail!("memory bounds require 1–4096 regions and 1024–16777216 smaps bytes");
    }
    let host = resource_io::read_bounded(Path::new("/proc/meminfo"), 65536)?;
    let host_bytes = parse_bytes(
        &host,
        &[
            "MemTotal",
            "MemAvailable",
            "MemFree",
            "Buffers",
            "Cached",
            "SReclaimable",
            "Shmem",
            "Slab",
            "SwapTotal",
            "SwapFree",
            "Dirty",
            "Writeback",
            "AnonPages",
            "PageTables",
            "KernelStack",
        ],
    )?;
    if !host_bytes.contains_key("MemTotal") || !host_bytes.contains_key("MemAvailable") {
        bail!("required memory counters are missing from meminfo");
    }
    let mut report = MemoryReport {
        pid, process_start_ticks: None, host_bytes,
        process_bytes: None, rollup_bytes: None, mappings: None, regions: None,
        pressure: None, cgroup: None, fault_rates: None, warnings: Vec::new(),
        note: "Kernel meminfo/PSI is not a container's cgroup limit. Virtual size is not resident memory. RSS can double-count shared pages; PSS apportions them. Cached/shared/reclaimable counters overlap: do not sum them. Per-region smaps is bounded and non-atomic; incomplete regions are discarded. VmSwap excludes shared-memory swap; rollup Swap/Pss and cgroup swap have different scopes. [heap] is only the brk heap, not all allocations; anonymous regions may contain other heaps/stacks. Allocation stacks are unavailable without a separate allocation profiler. No process memory contents are read. Fault rates require sample(); minor faults need not involve storage, major faults are not byte counts.".into(),
    };
    match resource_io::read_bounded(Path::new("/proc/pressure/memory"), 4096)
        .and_then(|text| parse_pressure(&text))
    {
        Ok(pressure) => report.pressure = Some(pressure),
        Err(error) => report
            .warnings
            .push(format!("kernel memory PSI unavailable: {error:#}")),
    }
    let Some(pid) = pid else { return Ok(report) };
    let before = crate::collector::process(pid)?;
    let dir = Path::new("/proc").join(pid.to_string());
    report.process_start_ticks = Some(before.start_ticks.to_string());
    for (name, keys, target) in [
        (
            "status",
            &[
                "VmSize", "VmRSS", "VmHWM", "VmData", "VmStk", "VmExe", "VmSwap", "RssAnon",
                "RssFile", "RssShmem",
            ][..],
            &mut report.process_bytes,
        ),
        (
            "smaps_rollup",
            &[
                "Rss",
                "Pss",
                "Pss_Anon",
                "Pss_File",
                "Pss_Shmem",
                "Shared_Clean",
                "Shared_Dirty",
                "Private_Clean",
                "Private_Dirty",
                "Anonymous",
                "Swap",
                "SwapPss",
            ][..],
            &mut report.rollup_bytes,
        ),
    ] {
        match resource_io::read_bounded(&dir.join(name), 1024 * 1024)
            .and_then(|text| parse_bytes(&text, keys))
        {
            Ok(values) if !values.is_empty() => *target = Some(values),
            Ok(_) => report
                .warnings
                .push(format!("{name}: no memory counters exposed")),
            Err(error) => report
                .warnings
                .push(format!("{name} unavailable: {error:#}")),
        }
    }
    match read_maps(&dir.join("maps")) {
        Ok(mappings) => report.mappings = Some(mappings),
        Err(error) => report
            .warnings
            .push(format!("virtual mappings unavailable: {error:#}")),
    }
    match fs::File::open(dir.join("smaps"))
        .map_err(anyhow::Error::from)
        .and_then(|file| read_regions(file, limits))
    {
        Ok(regions) => report.regions = Some(regions),
        Err(error) => report
            .warnings
            .push(format!("per-region smaps unavailable: {error:#}")),
    }
    let membership = resource_io::read_bounded(&dir.join("cgroup"), 65536);
    match membership
        .as_ref()
        .map_err(|e| anyhow::anyhow!("{e:#}"))
        .and_then(|membership| {
            let mounts =
                resource_io::read_bounded(Path::new("/proc/self/mountinfo"), 4 * 1024 * 1024)?;
            cgroup::collect(membership, &mounts)
        }) {
        Ok(cgroup) => report.cgroup = Some(cgroup),
        Err(error) => report
            .warnings
            .push(format!("cgroup memory unavailable: {error:#}")),
    }
    if let Ok(before_membership) = membership {
        match resource_io::read_bounded(&dir.join("cgroup"), 65536) {
            Ok(after) if after == before_membership => {}
            Ok(_) => {
                report.cgroup = None;
                report.warnings.push(
                    "cgroup membership changed during inspection; cgroup sample discarded".into(),
                );
            }
            Err(error) => {
                report.cgroup = None;
                report
                    .warnings
                    .push(format!("cgroup membership recheck failed: {error:#}"));
            }
        }
    }
    let after = crate::collector::process(pid)?;
    if before.start_ticks != after.start_ticks {
        bail!("PID {pid} was reused during memory inspection");
    }
    Ok(report)
}

pub fn sample(pid: Option<u32>, interval: Duration) -> Result<MemoryReport> {
    resource_io::interval(interval)?;
    if !cfg!(target_os = "linux") {
        bail!("memory sampling requires Linux /proc");
    }
    let before = pid.map(resource_io::stat).transpose()?;
    let at = Instant::now();
    std::thread::sleep(interval);
    let after = pid.map(resource_io::stat).transpose()?;
    let seconds = at.elapsed().as_secs_f64();
    let mut report = inspect(pid)?;
    if let (Some(before), Some(after)) = (before, after) {
        if before.start != after.start
            || report.process_start_ticks.as_deref() != Some(&after.start.to_string())
        {
            bail!("PID was reused during memory sampling");
        }
        let minor = resource_io::rate(before.minor, after.minor, seconds);
        let major = resource_io::rate(before.major, after.major, seconds);
        if minor.is_none() || major.is_none() {
            report
                .warnings
                .push("page-fault counters decreased; affected rates unavailable".into());
        }
        report.fault_rates = Some(FaultRates {
            interval_ms: seconds * 1000.0,
            minor_faults: after.minor.to_string(),
            major_faults: after.major.to_string(),
            minor_per_second: minor,
            major_per_second: major,
        });
    }
    Ok(report)
}

pub(crate) fn parse_pressure(text: &str) -> Result<Pressure> {
    let mut rows = BTreeMap::new();
    for line in text.lines() {
        let mut fields = line.split_whitespace();
        let kind = fields.next().context("missing PSI kind")?;
        if !matches!(kind, "some" | "full") || rows.contains_key(kind) {
            bail!("invalid/duplicate PSI row");
        }
        let mut values = BTreeMap::new();
        for field in fields {
            let (key, value) = field.split_once('=').context("invalid PSI field")?;
            if values.insert(key, value).is_some() {
                bail!("duplicate PSI field");
            }
        }
        let avg = |key| -> Result<f64> {
            let value: f64 = values.get(key).context("missing PSI average")?.parse()?;
            if !value.is_finite() || !(0.0..=100.0).contains(&value) {
                bail!("invalid PSI percentage");
            }
            Ok(value)
        };
        rows.insert(
            kind,
            PressureLine {
                avg10: avg("avg10")?,
                avg60: avg("avg60")?,
                avg300: avg("avg300")?,
                total_us: values
                    .get("total")
                    .context("missing PSI total")?
                    .parse::<u64>()?
                    .to_string(),
            },
        );
    }
    Ok(Pressure {
        some: rows.remove("some").context("missing PSI some row")?,
        full: rows.remove("full"),
    })
}

fn read_regions(reader: impl Read, limits: MemoryLimits) -> Result<RegionReport> {
    let mut reader = BufReader::new(reader.take(limits.max_smaps_bytes as u64 + 1));
    let mut result = RegionReport {
        regions: Vec::new(),
        partial: false,
        bytes_read: 0,
        max_regions: limits.max_regions,
        max_bytes: limits.max_smaps_bytes,
        warnings: Vec::new(),
    };
    let mut current: Option<RegionResidency> = None;
    let keys = [
        "Rss",
        "Pss",
        "Shared_Clean",
        "Shared_Dirty",
        "Private_Clean",
        "Private_Dirty",
        "Anonymous",
        "Swap",
        "SwapPss",
        "Referenced",
        "Locked",
        "AnonHugePages",
    ];
    loop {
        let mut line = String::new();
        let count = reader.read_line(&mut line)?;
        result.bytes_read += count;
        if result.bytes_read > limits.max_smaps_bytes {
            result.partial = true;
            result
                .warnings
                .push("smaps byte limit reached; last incomplete region discarded".into());
            break;
        }
        if count == 0 {
            if let Some(region) = current.take() {
                result.regions.push(region);
            }
            break;
        }
        let first = line.split_whitespace().next().unwrap_or("");
        if first.contains('-') && !first.contains(':') {
            if let Some(region) = current.take() {
                result.regions.push(region);
                if result.regions.len() == limits.max_regions {
                    result.partial = true;
                    result.warnings.push("smaps region limit reached".into());
                    break;
                }
            }
            current = Some(RegionResidency {
                mapping: parse_mapping(line.trim_end())?,
                bytes: BTreeMap::new(),
            });
        } else if let Some(region) = &mut current {
            region.bytes.extend(parse_bytes(&line, &keys)?);
        } else {
            bail!("smaps counters precede a mapping header");
        }
    }
    if result.regions.is_empty() && !result.partial {
        result.warnings.push("no smaps regions exposed".into());
    }
    Ok(result)
}

pub(crate) fn parse_bytes(text: &str, keys: &[&str]) -> Result<BTreeMap<String, String>> {
    let mut values = BTreeMap::new();
    for line in text.lines() {
        let Some((key, rest)) = line.split_once(':') else {
            continue;
        };
        if !keys.contains(&key) {
            continue;
        }
        let mut fields = rest.split_whitespace();
        let value: u64 = fields.next().context("missing memory value")?.parse()?;
        if fields.next() != Some("kB") {
            bail!("unsupported memory unit for {key}");
        }
        values.insert(
            key.into(),
            value
                .checked_mul(1024)
                .context("memory counter overflow")?
                .to_string(),
        );
    }
    Ok(values)
}

fn read_maps(path: &Path) -> Result<Vec<Mapping>> {
    use std::io::Read;
    let mut text = String::new();
    fs::File::open(path)?
        .take(8 * 1024 * 1024 + 1)
        .read_to_string(&mut text)?;
    if text.len() > 8 * 1024 * 1024 {
        bail!("maps exceeds the 8 MiB inspection limit");
    }
    text.lines().map(parse_mapping).collect()
}

fn parse_mapping(line: &str) -> Result<Mapping> {
    let mut rest = line;
    let mut fields = Vec::new();
    for _ in 0..5 {
        rest = rest.trim_start();
        let end = rest.find(char::is_whitespace).unwrap_or(rest.len());
        if end == 0 {
            bail!("truncated maps entry")
        }
        fields.push(&rest[..end]);
        rest = &rest[end..];
    }
    let (start, end) = fields[0].split_once('-').context("missing mapping range")?;
    let start = u64::from_str_radix(start, 16)?;
    let end = u64::from_str_radix(end, 16)?;
    let size = end.checked_sub(start).context("reversed mapping range")?;
    let path = rest.trim_start();
    let kind = if path == "[heap]" {
        "brk heap"
    } else if path == "[stack]" {
        "main stack"
    } else if path.is_empty() {
        "anonymous"
    } else if path.starts_with('[') {
        "special/named anonymous"
    } else {
        "file-backed"
    };
    Ok(Mapping {
        start: format!("0x{start:x}"),
        end: format!("0x{end:x}"),
        size_bytes: size.to_string(),
        permissions: fields[1].into(),
        offset: format!("0x{:x}", u64::from_str_radix(fields[2], 16)?),
        device: fields[3].into(),
        inode: fields[4].parse::<u64>()?.to_string(),
        path: path.into(),
        kind: kind.into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_preserve_large_addresses_and_paths_without_guessing_anonymous_heaps() {
        let map = parse_mapping(
            "ffffffff00001000-ffffffff00002000 rw-p 00001000 08:01 123 /tmp/a  b (deleted)",
        )
        .unwrap();
        assert_eq!(map.path, "/tmp/a  b (deleted)");
        assert_eq!(map.size_bytes, "4096");
        assert_eq!(map.start, "0xffffffff00001000");
        assert_eq!(
            parse_mapping("1000-2000 rw-p 0 00:00 0").unwrap().kind,
            "anonymous"
        );
        assert!(parse_mapping("2000-1000 rw-p 0 00:00 0").is_err());
        assert!(parse_mapping("1000-2000 rw-p").is_err());
        let values = parse_bytes("Rss: 123 kB\nPss: 100 kB", &["Pss"]).unwrap();
        assert_eq!(values["Pss"], "102400");
        assert!(parse_bytes("Pss: 18446744073709551615 kB", &["Pss"]).is_err());
    }

    #[test]
    fn smaps_limits_discard_incomplete_regions_without_making_up_residency() {
        let text = "1000-2000 rw-p 0 00:00 0 [heap]\nRss: 3 kB\nPss: 2 kB\nPrivate_Dirty: 1 kB\n\
            2000-3000 rw-p 0 00:00 0\nRss: 4 kB\n";
        let full = read_regions(text.as_bytes(), MemoryLimits::default()).unwrap();
        assert_eq!(full.regions.len(), 2);
        assert_eq!(full.regions[0].bytes["Rss"], "3072");
        assert_eq!(full.regions[0].bytes["Private_Dirty"], "1024");
        assert!(!full.regions[0].bytes.contains_key("Shared_Dirty"));
        assert!(!full.partial);
        let bounded = read_regions(
            text.as_bytes(),
            MemoryLimits {
                max_regions: 1,
                ..Default::default()
            },
        )
        .unwrap();
        assert!(bounded.partial);
        assert_eq!(bounded.regions.len(), 1);
        let bytes = read_regions(
            text.as_bytes(),
            MemoryLimits {
                max_smaps_bytes: 45,
                ..Default::default()
            },
        )
        .unwrap();
        assert!(bytes.partial);
        assert!(bytes.regions.is_empty());
        assert!(read_regions(b"Rss: 2 kB\n".as_slice(), MemoryLimits::default()).is_err());
        assert!(
            read_regions(
                b"1000-2000 rw-p 0 00:00 0\nRss: 2 MB\n".as_slice(),
                MemoryLimits::default()
            )
            .is_err()
        );
    }

    #[test]
    fn psi_validates_missing_nan_duplicate_and_exact_total_counters() {
        let pressure = parse_pressure(
            "some avg10=1.23 avg60=2.34 avg300=0.0 total=18446744073709551615\n\
            full avg10=0 avg60=0 avg300=0 total=0\n",
        )
        .unwrap();
        assert_eq!(pressure.some.total_us, u64::MAX.to_string());
        assert_eq!(pressure.full.unwrap().total_us, "0");
        assert!(parse_pressure("some avg10=NaN avg60=0 avg300=0 total=0").is_err());
        assert!(parse_pressure("some avg10=0 avg60=0 total=0").is_err());
        assert!(parse_pressure("some avg10=0 avg10=1 avg60=0 avg300=0 total=0").is_err());
        assert!(parse_pressure("full avg10=0 avg60=0 avg300=0 total=0").is_err());
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn reads_own_process_maps_and_memory_status() {
        let report = inspect(Some(std::process::id())).unwrap();
        assert!(report.host_bytes.contains_key("MemTotal"));
        assert!(report.process_bytes.unwrap().contains_key("VmRSS"));
        assert!(!report.mappings.unwrap().is_empty());
    }
}
