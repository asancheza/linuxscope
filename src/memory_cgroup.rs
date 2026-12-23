use crate::{resource_io::read_file, resource_root::Root};
use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    path::{Component, Path, PathBuf},
};

#[derive(Debug, Serialize)]
pub struct CgroupMemory {
    pub version: String,
    pub membership_path: String,
    pub mountpoint: String,
    pub mount_root: String,
    pub resolved_path: String,
    pub bytes: BTreeMap<String, String>,
    pub events: Option<BTreeMap<String, String>>,
    pub events_local: Option<BTreeMap<String, String>>,
    pub pressure: Option<super::Pressure>,
    pub warnings: Vec<String>,
    pub note: String,
}

fn clean_absolute(path: &Path) -> bool {
    path.is_absolute()
        && path
            .components()
            .all(|c| matches!(c, Component::RootDir | Component::Normal(_)))
        && !path.as_os_str().is_empty()
}

fn unescape(path: &str) -> String {
    path.replace("\\040", " ")
        .replace("\\011", "\t")
        .replace("\\012", "\n")
        .replace("\\134", "\\")
}

#[derive(Debug, PartialEq)]
struct Location {
    membership: PathBuf,
    mountpoint: PathBuf,
    root: PathBuf,
    relative: PathBuf,
}

fn resolve(membership: &str, mountinfo: &str) -> Result<Location> {
    let mut unified = None;
    for line in membership.lines() {
        let fields: Vec<_> = line.splitn(3, ':').collect();
        if fields.len() != 3 {
            bail!("malformed cgroup membership");
        }
        if fields[0] == "0"
            && fields[1].is_empty()
            && unified.replace(PathBuf::from(fields[2])).is_some()
        {
            bail!("duplicate unified cgroup membership");
        }
    }
    let membership =
        unified.context("cgroup v1 is unsupported; no unified v2 membership exposed")?;
    if !clean_absolute(&membership) {
        bail!("cgroup membership has unsafe or namespace-unreachable path");
    }
    let mut candidates = Vec::new();
    for line in mountinfo.lines() {
        let (prefix, suffix) = line.split_once(" - ").context("invalid mountinfo")?;
        let suffix: Vec<_> = suffix.split_whitespace().collect();
        if suffix.first() != Some(&"cgroup2") {
            continue;
        }
        let prefix: Vec<_> = prefix.split_whitespace().collect();
        if prefix.len() < 6 {
            bail!("truncated cgroup mountinfo");
        }
        let root = PathBuf::from(unescape(prefix[3]));
        let mountpoint = PathBuf::from(unescape(prefix[4]));
        if !clean_absolute(&root) || !clean_absolute(&mountpoint) {
            bail!("unsafe cgroup mount path");
        }
        if let Ok(relative) = membership.strip_prefix(&root) {
            candidates.push(Location {
                membership: membership.clone(),
                mountpoint,
                root: root.clone(),
                relative: relative.into(),
            });
        }
    }
    candidates.sort_by_key(|location| std::cmp::Reverse(location.root.components().count()));
    candidates.into_iter().next().context(
        "target cgroup is not reachable through collector cgroup2 mounts; namespace roots may differ"
    )
}

pub(super) fn collect(membership: &str, mountinfo: &str) -> Result<CgroupMemory> {
    let location = resolve(membership, mountinfo)?;
    let root = Root::new(&location.mountpoint)?;
    let directory = root.open(&location.relative, true)?;
    let identity = directory.metadata()?;
    let mut report = CgroupMemory {
        version: "v2".into(),
        membership_path: location.membership.display().to_string(),
        mountpoint: location.mountpoint.display().to_string(),
        mount_root: location.root.display().to_string(),
        resolved_path: location.mountpoint.join(&location.relative).display().to_string(),
        bytes: BTreeMap::new(), events: None, events_local: None, pressure: None,
        warnings: Vec::new(),
        note: "Target membership is resolved only against the collector's mount namespace. Counters cover this cgroup and descendants, not just the selected PID. memory.max/high are this node's settings, not the effective minimum across ancestors; 'max' means no limit at this node. memory.events is hierarchical; events.local is local. Membership, limits and counters may change during collection. No target mount path is opened.".into(),
    };
    for name in [
        "memory.current",
        "memory.max",
        "memory.high",
        "memory.low",
        "memory.min",
        "memory.swap.current",
        "memory.swap.max",
    ] {
        let value = root
            .open(&location.relative.join(name), false)
            .and_then(|file| read_file(file, 4096))
            .and_then(|text| {
                parse_value(
                    &text,
                    matches!(name, "memory.max" | "memory.high" | "memory.swap.max"),
                )
            });
        match value {
            Ok(value) => {
                report.bytes.insert(name.into(), value);
            }
            Err(error) => report
                .warnings
                .push(format!("{name} unavailable: {error:#}")),
        }
    }
    for (name, target) in [
        ("memory.events", &mut report.events),
        ("memory.events.local", &mut report.events_local),
    ] {
        match root
            .open(&location.relative.join(name), false)
            .and_then(|file| read_file(file, 65536))
            .and_then(|text| parse_events(&text))
        {
            Ok(events) => *target = Some(events),
            Err(error) => report
                .warnings
                .push(format!("{name} unavailable: {error:#}")),
        }
    }
    match root
        .open(&location.relative.join("memory.pressure"), false)
        .and_then(|file| read_file(file, 4096))
        .and_then(|text| super::parse_pressure(&text))
    {
        Ok(pressure) => report.pressure = Some(pressure),
        Err(error) => report
            .warnings
            .push(format!("memory.pressure unavailable: {error:#}")),
    }
    use std::os::unix::fs::MetadataExt;
    let after = root.open(&location.relative, true)?.metadata()?;
    if (identity.dev(), identity.ino()) != (after.dev(), after.ino()) {
        bail!("cgroup directory identity changed during inspection");
    }
    Ok(report)
}

fn parse_value(text: &str, unlimited: bool) -> Result<String> {
    let text = text.trim();
    if unlimited && text == "max" {
        return Ok("max".into());
    }
    Ok(text
        .parse::<u64>()
        .context("invalid cgroup byte counter")?
        .to_string())
}

fn parse_events(text: &str) -> Result<BTreeMap<String, String>> {
    let mut values = BTreeMap::new();
    for line in text.lines() {
        let fields: Vec<_> = line.split_whitespace().collect();
        if fields.len() != 2 || values.contains_key(fields[0]) {
            bail!("invalid/duplicate cgroup event");
        }
        values.insert(fields[0].into(), fields[1].parse::<u64>()?.to_string());
    }
    if values.is_empty() {
        bail!("no cgroup events exposed");
    }
    Ok(values)
}

#[derive(Debug)]
pub(crate) struct HealthCgroup {
    pub scope: String,
    pub identity: (u64, u64),
    pub files: BTreeMap<String, String>,
    pub warnings: Vec<String>,
}

/// Reuse the namespace-aware resolver and descriptor-rooted reads for health sampling.
pub(crate) fn collect_health(membership: &str, mounts: &str) -> Result<HealthCgroup> {
    use std::os::unix::fs::MetadataExt;
    let location = resolve(membership, mounts)?;
    let root = Root::new(&location.mountpoint)?;
    let meta = root.open(&location.relative, true)?.metadata()?;
    let mut report = HealthCgroup {
        scope: format!(
            "cgroup-v2 membership={} mount={} root={}",
            location.membership.display(),
            location.mountpoint.display(),
            location.root.display()
        ),
        identity: (meta.dev(), meta.ino()),
        files: BTreeMap::new(),
        warnings: Vec::new(),
    };
    for name in [
        "memory.current",
        "memory.max",
        "memory.high",
        "memory.swap.current",
        "memory.swap.max",
        "memory.events",
        "memory.events.local",
        "memory.pressure",
        "cpu.max",
        "cpu.stat",
        "cpu.pressure",
        "cpuset.cpus.effective",
    ] {
        match root
            .open(&location.relative.join(name), false)
            .and_then(|file| read_file(file, 16384))
        {
            Ok(text) => {
                report.files.insert(name.into(), text);
            }
            Err(error) => report.warnings.push(format!("{name}: {error:#}")),
        }
    }
    let after = root.open(&location.relative, true)?.metadata()?;
    if report.identity != (after.dev(), after.ino()) {
        bail!("cgroup directory identity changed during health collection");
    }
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_mount_root_and_component_boundaries_without_target_mounts() {
        let mounts = "1 0 0:1 / /sys/fs/cgroup rw - cgroup2 cgroup rw\n2 0 0:1 /tenant /limited\\040mount rw - cgroup2 cgroup rw";
        let location = resolve("0::/tenant/job\n", mounts).unwrap();
        assert_eq!(location.mountpoint, Path::new("/limited mount"));
        assert_eq!(location.relative, Path::new("job"));
        assert_eq!(resolve("0::/\n", mounts).unwrap().relative, Path::new(""));
        assert!(resolve("0::/tenant2\n", "2 0 0:1 /tenant /cg rw - cgroup2 cg rw").is_err());
        assert!(resolve("0::/../outside\n", mounts).is_err());
        assert!(resolve("0::/tenant/../../x\n", mounts).is_err());
        assert!(
            resolve("1:memory:/x\n", mounts)
                .unwrap_err()
                .to_string()
                .contains("v1")
        );
        assert!(resolve("0::/\n0::/x", mounts).is_err());
    }

    #[test]
    fn preserves_unlimited_large_counters_and_rejects_bad_values() {
        assert_eq!(parse_value("max\n", true).unwrap(), "max");
        assert!(parse_value("max", false).is_err());
        assert!(parse_value("-1", true).is_err());
        assert!(parse_events("oom 1\noom 2").is_err());
        assert!(parse_events("").is_err());
        assert_eq!(
            parse_events("oom 18446744073709551615").unwrap()["oom"],
            u64::MAX.to_string()
        );
    }

    #[test]
    fn inaccessible_counters_are_unknown_with_explicit_warnings() {
        let temp = tempfile::tempdir().unwrap();
        let mounts = format!(
            "1 0 0:1 / {} rw - cgroup2 cg rw",
            temp.path().canonicalize().unwrap().display()
        );
        let report = collect("0::/", &mounts).unwrap();
        assert!(report.bytes.is_empty());
        assert!(report.events.is_none());
        assert!(
            report
                .warnings
                .iter()
                .any(|w| w.contains("memory.current unavailable"))
        );
    }

    #[test]
    fn permission_denied_limit_does_not_turn_into_zero_or_max() {
        use std::os::unix::fs::PermissionsExt;
        if unsafe { libc::geteuid() } == 0 {
            return;
        }
        let temp = tempfile::tempdir().unwrap();
        let limit = temp.path().join("memory.max");
        std::fs::write(&limit, "4096").unwrap();
        std::fs::set_permissions(&limit, std::fs::Permissions::from_mode(0o0)).unwrap();
        let mounts = format!(
            "1 0 0:1 / {} rw - cgroup2 cg rw",
            temp.path().canonicalize().unwrap().display()
        );
        let report = collect("0::/", &mounts).unwrap();
        assert!(!report.bytes.contains_key("memory.max"));
        assert!(
            report
                .warnings
                .iter()
                .any(|w| w.contains("memory.max unavailable") && w.contains("Permission denied"))
        );
        std::fs::set_permissions(&limit, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
}
