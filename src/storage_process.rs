use crate::{model::Inspection, resource_io};
use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    path::Path,
    time::{Duration, Instant},
};

#[derive(Debug, Serialize)]
pub struct ProcessIoReport {
    pub pid: u32,
    pub process_start_ticks: String,
    pub interval_ms: f64,
    pub counters: Option<BTreeMap<String, String>>,
    pub per_second: Option<BTreeMap<String, Option<f64>>>,
    pub warnings: Vec<String>,
    pub note: String,
}

#[derive(Debug, Serialize)]
pub struct OpenDeletedFile {
    pub fd: i32,
    pub target: String,
    pub device: Option<String>,
    pub inode: Option<String>,
    pub mount_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct OpenDeletedReport {
    pub pid: u32,
    pub process_start_ticks: String,
    pub descriptors: Vec<OpenDeletedFile>,
    pub warnings: Vec<String>,
    pub note: String,
}

pub fn open_deleted(inspection: &Inspection) -> OpenDeletedReport {
    OpenDeletedReport {
        pid: inspection.process.pid,
        process_start_ticks: inspection.process.start_ticks.to_string(),
        descriptors: inspection.descriptors.iter()
            .filter(|fd| fd.kind == "file" && fd.unlinked == Some(true))
            .map(|fd| OpenDeletedFile {
                fd: fd.fd, target: fd.target.clone(),
                device: fd.device.map(|n| n.to_string()),
                inode: fd.inode.map(|n| n.to_string()),
                mount_id: fd.mount_id.map(|n| n.to_string()),
            }).collect(),
        warnings: inspection.warnings.clone(),
        note: "Evidence reused only from the selected process's existing FD inspection; no process inventory scan. unlinked means observed link count zero, not a '(deleted)' path suffix. This includes non-persistent files such as memfd; it does not prove reclaimable disk bytes. Repeated descriptors may reference the same object; there is no byte sum. FDs may close or be reused after inspection; incomplete/permission-denied collection can miss files.".into(),
    }
}

fn parse_io(text: &str) -> Result<BTreeMap<String, u64>> {
    let mut values = BTreeMap::new();
    for line in text.lines() {
        let (key, value) = line
            .split_once(':')
            .context("malformed process I/O counter")?;
        if !matches!(
            key,
            "rchar"
                | "wchar"
                | "syscr"
                | "syscw"
                | "read_bytes"
                | "write_bytes"
                | "cancelled_write_bytes"
        ) {
            continue;
        }
        if values
            .insert(key.into(), value.trim().parse::<u64>()?)
            .is_some()
        {
            bail!("duplicate process I/O counter {key}");
        }
    }
    if values.is_empty() {
        bail!("no process I/O counters exposed");
    }
    Ok(values)
}

struct IoSample {
    start: u64,
    counters: Option<BTreeMap<String, u64>>,
    at: Instant,
}

fn capture(pid: u32, warnings: &mut Vec<String>) -> Result<IoSample> {
    let before = resource_io::stat(pid)?;
    let at = Instant::now();
    let counters = match resource_io::read_bounded(
        &Path::new("/proc").join(pid.to_string()).join("io"),
        65536,
    )
    .and_then(|text| parse_io(&text))
    {
        Ok(counters) => Some(counters),
        Err(error) => {
            warnings.push(format!("PID {pid} /proc/PID/io unavailable: {error:#}"));
            None
        }
    };
    if before.start != resource_io::stat(pid)?.start {
        bail!("PID {pid} was reused during process I/O collection");
    }
    Ok(IoSample {
        start: before.start,
        counters,
        at,
    })
}

pub fn sample_process_io(pid: u32, interval: Duration) -> Result<ProcessIoReport> {
    if !cfg!(target_os = "linux") {
        bail!("process I/O sampling requires Linux /proc");
    }
    resource_io::interval(interval)?;
    let mut warnings = Vec::new();
    let before = capture(pid, &mut warnings)?;
    std::thread::sleep(interval);
    let after = capture(pid, &mut warnings)?;
    io_delta(pid, before, after, warnings)
}

fn io_delta(
    pid: u32,
    before: IoSample,
    after: IoSample,
    mut warnings: Vec<String>,
) -> Result<ProcessIoReport> {
    if before.start != after.start {
        bail!("PID {pid} was reused during process I/O sampling");
    }
    let seconds = after.at.duration_since(before.at).as_secs_f64();
    let per_second =
        before
            .counters
            .as_ref()
            .zip(after.counters.as_ref())
            .map(|(before, after)| {
                [
                    "rchar",
                    "wchar",
                    "syscr",
                    "syscw",
                    "read_bytes",
                    "write_bytes",
                    "cancelled_write_bytes",
                ]
                .into_iter()
                .map(|key| {
                    let rate = before
                        .get(key)
                        .zip(after.get(key))
                        .and_then(|(&before, &after)| resource_io::rate(before, after, seconds));
                    if rate.is_none() {
                        warnings.push(format!("{key}: missing/reset counter; rate unavailable"));
                    }
                    (key.into(), rate)
                })
                .collect()
            });
    Ok(ProcessIoReport {
        pid, process_start_ticks: after.start.to_string(), interval_ms: seconds * 1000.0,
        counters: after.counters.map(|values| values.into_iter().map(|(k, v)| (k, v.to_string())).collect()),
        per_second, warnings,
        note: "rchar/wchar count syscall-interface bytes (including cached files, terminals and pipes), not storage traffic. syscr/syscw count read/write-family calls. read_bytes/write_bytes are kernel storage-accounting bytes, not block-device totals or synchronous completion. cancelled_write_bytes is reported separately, never subtracted as a disk throughput estimate. Process accounting can include waited-for children; task lifetime/reaping can affect deltas. Missing/permission-denied counters and resets produce unavailable rates, not zero. Samples are non-atomic and guarded by PID + start ticks.".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(start: u64, value: u64, at: Instant) -> IoSample {
        IoSample {
            start,
            counters: Some(BTreeMap::from([("read_bytes".into(), value)])),
            at,
        }
    }

    #[test]
    fn io_deltas_distinguish_reset_missing_and_reused_identity() {
        let at = Instant::now();
        let report = io_delta(
            1,
            sample(7, 4, at),
            sample(7, 1028, at + Duration::from_secs(2)),
            vec![],
        )
        .unwrap();
        assert_eq!(
            report.per_second.as_ref().unwrap()["read_bytes"],
            Some(512.0)
        );
        assert_eq!(report.per_second.as_ref().unwrap()["rchar"], None);
        assert_eq!(report.counters.unwrap()["read_bytes"], "1028");
        let report = io_delta(
            1,
            sample(7, 8, at),
            sample(7, 4, at + Duration::from_secs(1)),
            vec![],
        )
        .unwrap();
        assert_eq!(report.per_second.unwrap()["read_bytes"], None);
        assert!(
            io_delta(
                1,
                sample(7, 4, at),
                sample(8, 8, at + Duration::from_secs(1)),
                vec![]
            )
            .is_err()
        );
        assert!(parse_io("read_bytes: 1\nread_bytes: 2").is_err());
        assert!(parse_io("read_bytes: -1").is_err());
        assert!(parse_io("").is_err());
        assert_eq!(
            parse_io("rchar: 18446744073709551615").unwrap()["rchar"],
            u64::MAX
        );
    }

    #[test]
    fn open_deleted_uses_link_count_evidence_not_a_path_suffix_or_total() {
        let process = crate::model::Process {
            pid: 7,
            parent_pid: 1,
            start_ticks: 123,
            name: "owned".into(),
            state: "S".into(),
            threads: 1,
            rss_bytes: 0,
            fd_count: Some(2),
        };
        let descriptors = [false, true]
            .into_iter()
            .enumerate()
            .map(|(i, unlinked)| crate::model::Descriptor {
                fd: i as i32,
                target: "/file (deleted)".into(),
                kind: "file".into(),
                position: None,
                flags_octal: None,
                mount_id: Some(u64::MAX),
                device: Some(1),
                inode: Some(42),
                unlinked: Some(unlinked),
            })
            .collect::<Vec<_>>();
        let graph = crate::model::resource_graph(&process, &descriptors);
        let inspection = Inspection {
            process,
            executable: None,
            fd_soft_limit: None,
            descriptors,
            sockets: vec![],
            graph,
            warnings: vec!["FD 9 permission denied".into()],
        };
        let report = open_deleted(&inspection);
        assert_eq!(report.descriptors.len(), 1);
        assert_eq!(report.descriptors[0].fd, 1);
        assert_eq!(report.descriptors[0].mount_id, Some(u64::MAX.to_string()));
        assert_eq!(report.process_start_ticks, "123");
        assert_eq!(report.warnings, inspection.warnings);
    }
}
