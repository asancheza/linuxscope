use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{collections::BTreeMap, fs, path::Path};

#[derive(Debug, Serialize)]
pub struct MemoryReport {
    pub pid: Option<u32>,
    pub process_start_ticks: Option<String>,
    pub host_bytes: BTreeMap<String, String>,
    pub process_bytes: Option<BTreeMap<String, String>>,
    pub rollup_bytes: Option<BTreeMap<String, String>>,
    pub mappings: Option<Vec<Mapping>>,
    pub warnings: Vec<String>,
    pub note: String,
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
    if !cfg!(target_os = "linux") {
        bail!("memory inspection requires Linux /proc");
    }
    let host = fs::read_to_string("/proc/meminfo").context("reading meminfo")?;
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
        process_bytes: None, rollup_bytes: None, mappings: None, warnings: Vec::new(),
        note: "Kernel meminfo is not a container's cgroup limit. Virtual size is not resident memory. RSS can double-count shared pages across processes; PSS apportions them. Cached, shared and reclaimable fields overlap: do not sum them. Rollup values describe the process, not individual mappings. [heap] is only the traditional brk heap and [stack] usually identifies the main thread stack; anonymous regions can contain other heaps/stacks. No process memory contents are read. Cgroup limits, page-fault rates and per-mapping smaps are not collected yet.".into(),
    };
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
        match fs::read_to_string(dir.join(name))
            .map_err(anyhow::Error::from)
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
    let after = crate::collector::process(pid)?;
    if before.start_ticks != after.start_ticks {
        bail!("PID {pid} was reused during memory inspection");
    }
    Ok(report)
}

fn parse_bytes(text: &str, keys: &[&str]) -> Result<BTreeMap<String, String>> {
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
    #[cfg(target_os = "linux")]
    fn reads_own_process_maps_and_memory_status() {
        let report = inspect(Some(std::process::id())).unwrap();
        assert!(report.host_bytes.contains_key("MemTotal"));
        assert!(report.process_bytes.unwrap().contains_key("VmRSS"));
        assert!(!report.mappings.unwrap().is_empty());
    }
}
