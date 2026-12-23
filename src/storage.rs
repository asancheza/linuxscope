use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs,
    time::{Duration, Instant},
};

#[cfg(unix)]
#[path = "storage_files.rs"]
mod files;
#[cfg(unix)]
pub use files::{
    DirectoryEntry, DirectoryReport, FileMetadata, FilesystemExplorer, ScanLimits, ScanReport,
};

#[path = "storage_process.rs"]
mod process;
pub use process::{
    OpenDeletedFile, OpenDeletedReport, ProcessIoReport, open_deleted, sample_process_io,
};

#[derive(Debug, Serialize)]
pub struct StorageReport {
    pub interval_ms: f64,
    pub mounts: Vec<Mount>,
    pub devices: Vec<Device>,
    pub warnings: Vec<String>,
    pub note: String,
}

#[derive(Debug, Serialize)]
pub struct Mount {
    pub device: String,
    pub root: String,
    pub mountpoint: String,
    pub fs_type: String,
    pub source: String,
    pub read_only: bool,
    pub total_bytes: Option<String>,
    pub free_bytes: Option<String>,
    pub available_bytes: Option<String>,
    pub total_inodes: Option<String>,
    pub free_inodes: Option<String>,
    pub capacity_note: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Device {
    pub name: String,
    pub device: String,
    pub read_iops: Option<f64>,
    pub write_iops: Option<f64>,
    pub read_bytes_per_second: Option<f64>,
    pub write_bytes_per_second: Option<f64>,
    pub mean_read_ms: Option<f64>,
    pub mean_write_ms: Option<f64>,
    pub average_queue: Option<f64>,
    pub in_flight: u64,
}

type Counters = BTreeMap<(String, String), [u64; 11]>;

pub fn inspect(interval: Duration) -> Result<StorageReport> {
    if !cfg!(target_os = "linux") {
        bail!("storage inspection requires Linux /proc");
    }
    if !(Duration::from_millis(50)..=Duration::from_secs(2)).contains(&interval) {
        bail!("storage sampling interval must be between 50 and 2000 milliseconds");
    }
    let before = parse_diskstats(&fs::read_to_string("/proc/diskstats")?)?;
    let at = Instant::now();
    std::thread::sleep(interval);
    let after = parse_diskstats(&fs::read_to_string("/proc/diskstats")?)?;
    let seconds = at.elapsed().as_secs_f64();
    let mut warnings = Vec::new();
    let devices = after
        .iter()
        .map(|(key, counters)| {
            let device = device_delta(key, before.get(key), counters, seconds);
            if device.read_iops.is_none() {
                warnings.push(format!(
                    "{}: new device or counters reset; rates unavailable",
                    key.1
                ));
            }
            device
        })
        .collect();
    let mounts = fs::read_to_string("/proc/self/mountinfo")?
        .lines()
        .map(|line| {
            let mut mount = parse_mount(line)?;
            fill_capacity(&mut mount);
            Ok(mount)
        })
        .collect::<Result<_>>()?;
    Ok(StorageReport {
        interval_ms: seconds * 1000.0, mounts, devices, warnings,
        note: "Mounts belong to the collector's mount namespace. Block counters describe visible kernel devices, not a process or container quota. Partitions, device-mapper layers and repeated mounts can overlap: never sum all rows as unique disk usage. Diskstats sectors are always 512 bytes. Mean latency covers completed reads/writes, not percentiles; zero completions have unknown latency. Queue is a weighted-time estimate, not hardware saturation. No recursive directory scan or file contents are read. Network/FUSE/autofs capacity queries are skipped to avoid remote calls or automounts; other filesystem calls can still block.".into(),
    })
}

pub(crate) fn parse_diskstats(text: &str) -> Result<Counters> {
    let mut result = BTreeMap::new();
    for line in text.lines() {
        let fields: Vec<_> = line.split_whitespace().collect();
        if fields.len() < 14 {
            bail!("truncated diskstats entry")
        }
        let mut counters = [0; 11];
        for (i, counter) in counters.iter_mut().enumerate() {
            *counter = fields[i + 3].parse()?;
        }
        result.insert(
            (format!("{}:{}", fields[0], fields[1]), fields[2].into()),
            counters,
        );
    }
    Ok(result)
}

fn device_delta(
    key: &(String, String),
    before: Option<&[u64; 11]>,
    after: &[u64; 11],
    seconds: f64,
) -> Device {
    let delta = before.and_then(|before| {
        let mut delta = [0.0; 11];
        for i in [0, 1, 2, 3, 4, 5, 6, 7, 9, 10] {
            delta[i] = after[i].checked_sub(before[i])? as f64;
        }
        Some(delta)
    });
    Device {
        name: key.1.clone(),
        device: key.0.clone(),
        read_iops: delta.map(|d| d[0] / seconds),
        write_iops: delta.map(|d| d[4] / seconds),
        read_bytes_per_second: delta.map(|d| d[2] * 512.0 / seconds),
        write_bytes_per_second: delta.map(|d| d[6] * 512.0 / seconds),
        mean_read_ms: delta.and_then(|d| (d[0] > 0.0).then(|| d[3] / d[0])),
        mean_write_ms: delta.and_then(|d| (d[4] > 0.0).then(|| d[7] / d[4])),
        average_queue: delta.map(|d| d[10] / (seconds * 1000.0)),
        in_flight: after[8],
    }
}

fn unescape(path: &str) -> String {
    path.replace("\\040", " ")
        .replace("\\011", "\t")
        .replace("\\012", "\n")
        .replace("\\134", "\\")
}

pub(crate) fn parse_mount(line: &str) -> Result<Mount> {
    let (prefix, suffix) = line
        .split_once(" - ")
        .context("invalid mountinfo separator")?;
    let prefix: Vec<_> = prefix.split_whitespace().collect();
    let suffix: Vec<_> = suffix.split_whitespace().collect();
    if prefix.len() < 6 || suffix.len() < 3 {
        bail!("truncated mountinfo")
    }
    Ok(Mount {
        device: prefix[2].into(),
        root: unescape(prefix[3]),
        mountpoint: unescape(prefix[4]),
        fs_type: suffix[0].into(),
        source: unescape(suffix[1]),
        read_only: prefix[5].split(',').any(|flag| flag == "ro"),
        total_bytes: None,
        free_bytes: None,
        available_bytes: None,
        total_inodes: None,
        free_inodes: None,
        capacity_note: None,
    })
}

pub(crate) fn fill_capacity(mount: &mut Mount) {
    if !matches!(
        mount.fs_type.as_str(),
        "ext2"
            | "ext3"
            | "ext4"
            | "xfs"
            | "btrfs"
            | "tmpfs"
            | "ramfs"
            | "devtmpfs"
            | "overlay"
            | "aufs"
            | "zfs"
            | "f2fs"
            | "bcachefs"
            | "iso9660"
            | "erofs"
            | "squashfs"
            | "vfat"
            | "msdos"
            | "ntfs"
            | "ntfs3"
            | "udf"
    ) {
        mount.capacity_note = Some("Capacity queried only for known local filesystem types; virtual/network/FUSE/unknown types are skipped".into());
        return;
    }
    #[cfg(unix)]
    {
        let path = match std::ffi::CString::new(mount.mountpoint.as_bytes()) {
            Ok(path) => path,
            Err(error) => {
                mount.capacity_note = Some(error.to_string());
                return;
            }
        };
        let mut stat = std::mem::MaybeUninit::<libc::statvfs>::uninit();
        // The kernel writes the complete statvfs structure on success.
        if unsafe { libc::statvfs(path.as_ptr(), stat.as_mut_ptr()) } != 0 {
            mount.capacity_note = Some(format!(
                "statvfs unavailable: {}",
                std::io::Error::last_os_error()
            ));
            return;
        }
        let stat = unsafe { stat.assume_init() };
        let bytes =
            |blocks: libc::fsblkcnt_t| (u128::from(blocks) * u128::from(stat.f_frsize)).to_string();
        mount.total_bytes = Some(bytes(stat.f_blocks));
        mount.free_bytes = Some(bytes(stat.f_bfree));
        mount.available_bytes = Some(bytes(stat.f_bavail));
        if stat.f_files > 0 {
            mount.total_inodes = Some(stat.f_files.to_string());
            mount.free_inodes = Some(stat.f_ffree.to_string());
        } else {
            mount.capacity_note = Some("Filesystem does not report inode counts".into());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn disk_intervals_use_512_byte_sectors_and_allow_decreasing_inflight_gauges() {
        let before = [10, 0, 20, 40, 4, 0, 8, 12, 9, 10, 20];
        let after = [12, 0, 24, 50, 5, 0, 10, 16, 0, 15, 30];
        let device = device_delta(&("8:0".into(), "sda".into()), Some(&before), &after, 0.5);
        assert_eq!(device.read_iops, Some(4.0));
        assert_eq!(device.read_bytes_per_second, Some(4096.0));
        assert_eq!(device.mean_read_ms, Some(5.0));
        assert_eq!(device.average_queue, Some(0.02));
        assert_eq!(device.in_flight, 0);
        let idle = device_delta(&("8:0".into(), "sda".into()), Some(&after), &after, 0.5);
        assert_eq!(idle.read_iops, Some(0.0));
        assert_eq!(idle.mean_read_ms, None);
        assert!(
            device_delta(&("8:0".into(), "sda".into()), Some(&after), &before, 0.5)
                .read_iops
                .is_none()
        );
    }

    #[test]
    fn mountinfo_preserves_spaces_ro_and_mount_namespace_root() {
        let mount =
            parse_mount(r"12 1 8:1 /sub /my\040disk ro,relatime shared:2 - ext4 /dev/sda1 rw")
                .unwrap();
        assert_eq!(mount.mountpoint, "/my disk");
        assert_eq!(mount.root, "/sub");
        assert!(mount.read_only);
        assert!(parse_mount("invalid").is_err());
    }
}
